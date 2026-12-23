import type { Theme } from './theme';

export type AccentId = 'lime' | 'emerald' | 'sky' | 'violet' | 'rose' | 'amber' | 'teal';
export type AccentChoice = AccentId | 'custom';
export type BackgroundId = 'default' | 'ocean' | 'forest' | 'sand' | 'plum';
export type BackgroundChoice = BackgroundId | 'custom';
export type BackgroundDesign = 'solid' | 'glow' | 'grid' | 'dots';
export type SidebarId = 'classic' | 'ocean' | 'forest' | 'sand' | 'plum';
export type SidebarChoice = SidebarId | 'custom';

export interface AppearanceSettings {
  theme: Theme;
  accent: AccentChoice;
  customAccent: string;
  background: BackgroundChoice;
  customBackground: string;
  design: BackgroundDesign;
  sidebar: SidebarChoice;
  customSidebar: string;
}

export const DEFAULT_CUSTOM_ACCENT = '#a3e635';
export const DEFAULT_CUSTOM_BACKGROUND = '#111318';
export const DEFAULT_CUSTOM_SIDEBAR = '#191c23';

export const ACCENT_PRESETS: Array<{ id: AccentId; label: string; color: string }> = [
  { id: 'lime', label: 'Lime', color: '#a3e635' },
  { id: 'emerald', label: 'Emerald', color: '#10b981' },
  { id: 'sky', label: 'Sky', color: '#38bdf8' },
  { id: 'violet', label: 'Violet', color: '#8b5cf6' },
  { id: 'rose', label: 'Rose', color: '#f43f5e' },
  { id: 'amber', label: 'Amber', color: '#f59e0b' },
  { id: 'teal', label: 'Teal', color: '#14b8a6' }
];

export const BACKGROUND_PRESETS: Array<{ id: BackgroundId; label: string; dark: string; light: string }> = [
  { id: 'default', label: 'Classic', dark: '#111318', light: '#f3f4f6' },
  { id: 'ocean', label: 'Ocean', dark: '#0a1524', light: '#edf4fb' },
  { id: 'forest', label: 'Forest', dark: '#0b1712', light: '#eef6f0' },
  { id: 'sand', label: 'Sand', dark: '#17130d', light: '#f7f1e6' },
  { id: 'plum', label: 'Plum', dark: '#160f1d', light: '#f6eef8' }
];

export const DESIGN_PRESETS: Array<{ id: BackgroundDesign; label: string }> = [
  { id: 'solid', label: 'Solid' },
  { id: 'glow', label: 'Soft glow' },
  { id: 'grid', label: 'Grid' },
  { id: 'dots', label: 'Dots' }
];

export const SIDEBAR_PRESETS: Array<{ id: SidebarId; label: string; dark: string; light: string }> = [
  { id: 'classic', label: 'Classic', dark: '#191c23', light: '#e8ebf0' },
  { id: 'ocean', label: 'Ocean', dark: '#0e1b2c', light: '#e2edf7' },
  { id: 'forest', label: 'Forest', dark: '#0d1c15', light: '#e2efe5' },
  { id: 'sand', label: 'Sand', dark: '#1d1710', light: '#f1e7d8' },
  { id: 'plum', label: 'Plum', dark: '#1c1127', light: '#f0e5f6' }
];

const ACCENT_IDS = new Set<string>(ACCENT_PRESETS.map((preset) => preset.id));
const BACKGROUND_IDS = new Set<string>(BACKGROUND_PRESETS.map((preset) => preset.id));
const DESIGN_IDS = new Set<string>(DESIGN_PRESETS.map((preset) => preset.id));
const SIDEBAR_IDS = new Set<string>(SIDEBAR_PRESETS.map((preset) => preset.id));
const STORAGE_PREFIX = 'gymflow.appearance.';
const HEX_PATTERN = /^#[0-9a-f]{6}$/i;
const ACCENT_VARIABLES = [
  '--accent',
  '--accent-strong',
  '--accent-ink',
  '--accent-soft',
  '--accent-text',
  '--focus-ring'
] as const;
const SIDEBAR_VARIABLES = [
  '--sidebar-bg',
  '--sidebar-border',
  '--sidebar-text',
  '--sidebar-muted',
  '--sidebar-hover',
  '--sidebar-active',
  '--sidebar-label',
  '--sidebar-avatar-bg',
  '--sidebar-avatar-border'
] as const;
const PAGE_VARIABLES = [
  '--page-text',
  '--page-text-2',
  '--page-text-3',
  '--page-border',
  '--bg-pattern-line'
] as const;

export function defaultAppearance(theme: Theme): AppearanceSettings {
  return {
    theme,
    accent: 'lime',
    customAccent: DEFAULT_CUSTOM_ACCENT,
    background: 'default',
    customBackground: DEFAULT_CUSTOM_BACKGROUND,
    design: 'solid',
    sidebar: 'classic',
    customSidebar: DEFAULT_CUSTOM_SIDEBAR
  };
}

export function appearanceStorageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

function normalizeHex(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_PATTERN.test(value) ? value.toLowerCase() : fallback;
}

export function normalizeAppearance(value: unknown, baseTheme: Theme): AppearanceSettings {
  const fallback = defaultAppearance(baseTheme);
  if (!value || typeof value !== 'object') return fallback;
  const record = value as Record<string, unknown>;

  const theme: Theme = record.theme === 'light' ? 'light' : record.theme === 'dark' ? 'dark' : fallback.theme;
  const accent =
    typeof record.accent === 'string' && (record.accent === 'custom' || ACCENT_IDS.has(record.accent))
      ? (record.accent as AccentChoice)
      : fallback.accent;
  const background: BackgroundChoice =
    typeof record.background === 'string' &&
    (record.background === 'custom' || BACKGROUND_IDS.has(record.background))
      ? (record.background as BackgroundChoice)
      : fallback.background;
  const design =
    typeof record.design === 'string' && DESIGN_IDS.has(record.design)
      ? (record.design as BackgroundDesign)
      : fallback.design;
  const sidebar =
    typeof record.sidebar === 'string' && (record.sidebar === 'custom' || SIDEBAR_IDS.has(record.sidebar))
      ? (record.sidebar as SidebarChoice)
      : fallback.sidebar;

  return {
    theme,
    accent,
    customAccent: normalizeHex(record.customAccent, fallback.customAccent),
    background,
    customBackground: normalizeHex(record.customBackground, fallback.customBackground),
    design,
    sidebar,
    customSidebar: normalizeHex(record.customSidebar, fallback.customSidebar)
  };
}

export function loadAppearance(userId: string, baseTheme: Theme): AppearanceSettings {
  if (typeof window === 'undefined') return defaultAppearance(baseTheme);
  try {
    const stored = window.localStorage.getItem(appearanceStorageKey(userId));
    if (!stored) return defaultAppearance(baseTheme);
    return normalizeAppearance(JSON.parse(stored) as unknown, baseTheme);
  } catch {
    return defaultAppearance(baseTheme);
  }
}

export function saveAppearance(userId: string, appearance: AppearanceSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(appearanceStorageKey(userId), JSON.stringify(appearance));
  } catch {
    // Appearance still works for this session if local storage is unavailable.
  }
}

function hexToRgb(hex: string): [number, number, number] | null {
  if (!HEX_PATTERN.test(hex)) return null;
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16)
  ];
}

function rgbToHex(red: number, green: number, blue: number): string {
  const channel = (value: number): string =>
    Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
  return `#${channel(red)}${channel(green)}${channel(blue)}`;
}

export function mixHex(from: string, to: string, amount: number): string {
  const source = hexToRgb(from);
  const target = hexToRgb(to);
  if (!source || !target) return from;
  const weight = Math.max(0, Math.min(1, amount));
  return rgbToHex(
    source[0] + (target[0] - source[0]) * weight,
    source[1] + (target[1] - source[1]) * weight,
    source[2] + (target[2] - source[2]) * weight
  );
}

function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const channels = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
}

function contrastRatio(first: string, second: string): number {
  const firstLuminance = relativeLuminance(first);
  const secondLuminance = relativeLuminance(second);
  return (
    (Math.max(firstLuminance, secondLuminance) + 0.05) /
    (Math.min(firstLuminance, secondLuminance) + 0.05)
  );
}

function accentInk(accent: string): string {
  return contrastRatio(accent, '#111318') >= contrastRatio(accent, '#ffffff') ? '#111318' : '#ffffff';
}

export function getAccentColor(settings: AppearanceSettings): string {
  if (settings.accent === 'custom') {
    return normalizeHex(settings.customAccent, DEFAULT_CUSTOM_ACCENT);
  }
  return ACCENT_PRESETS.find((preset) => preset.id === settings.accent)?.color ?? DEFAULT_CUSTOM_ACCENT;
}

export function getSidebarColor(settings: AppearanceSettings): string {
  if (settings.sidebar === 'custom') {
    return normalizeHex(settings.customSidebar, DEFAULT_CUSTOM_SIDEBAR);
  }
  const preset = SIDEBAR_PRESETS.find((item) => item.id === settings.sidebar);
  return preset ? preset[settings.theme] : SIDEBAR_PRESETS[0]?.[settings.theme] ?? DEFAULT_CUSTOM_SIDEBAR;
}

export function getBackgroundColor(settings: AppearanceSettings): string {
  if (settings.background === 'custom') {
    return normalizeHex(settings.customBackground, DEFAULT_CUSTOM_BACKGROUND);
  }
  const preset = BACKGROUND_PRESETS.find((item) => item.id === settings.background);
  return preset ? preset[settings.theme] : DEFAULT_CUSTOM_BACKGROUND;
}

function clearAccentVariables(root: HTMLElement): void {
  for (const property of ACCENT_VARIABLES) root.style.removeProperty(property);
}

function clearSidebarVariables(root: HTMLElement): void {
  for (const property of SIDEBAR_VARIABLES) root.style.removeProperty(property);
}

function clearPageVariables(root: HTMLElement): void {
  for (const property of PAGE_VARIABLES) root.style.removeProperty(property);
}

function readableSidebarText(background: string): string {
  return contrastRatio(background, '#f5f5f5') >= contrastRatio(background, '#161a21') ? '#f5f5f5' : '#161a21';
}

function applySidebarVariables(root: HTMLElement, sidebarColor: string): void {
  const text = readableSidebarText(sidebarColor);
  const textRgb = hexToRgb(text);
  root.style.setProperty('--sidebar-bg', sidebarColor);
  root.style.setProperty('--sidebar-text', text);
  root.style.setProperty('--sidebar-muted', mixHex(sidebarColor, text, 0.62));
  root.style.setProperty('--sidebar-hover', mixHex(sidebarColor, text, 0.07));
  root.style.setProperty('--sidebar-active', mixHex(sidebarColor, text, 0.13));
  root.style.setProperty('--sidebar-label', mixHex(sidebarColor, text, 0.52));
  root.style.setProperty('--sidebar-avatar-bg', mixHex(sidebarColor, text, 0.16));
  if (textRgb) {
    root.style.setProperty('--sidebar-border', `rgba(${textRgb.join(', ')}, 0.1)`);
    root.style.setProperty('--sidebar-avatar-border', `rgba(${textRgb.join(', ')}, 0.12)`);
  }
}

function applyPageVariables(root: HTMLElement, backgroundColor: string): void {
  const text = readableSidebarText(backgroundColor);
  const textRgb = hexToRgb(text);
  root.style.setProperty('--page-text', text);
  root.style.setProperty('--page-text-2', mixHex(backgroundColor, text, 0.75));
  root.style.setProperty('--page-text-3', mixHex(backgroundColor, text, 0.6));
  if (textRgb) {
    root.style.setProperty('--page-border', `rgba(${textRgb.join(', ')}, 0.14)`);
    root.style.setProperty('--bg-pattern-line', `rgba(${textRgb.join(', ')}, 0.1)`);
  }
}

function applyAccentVariables(root: HTMLElement, accent: string, theme: Theme): void {
  const rgb = hexToRgb(accent);
  if (!rgb) {
    clearAccentVariables(root);
    return;
  }
  const strong = mixHex(accent, theme === 'dark' ? '#ffffff' : '#000000', theme === 'dark' ? 0.15 : 0.08);
  const accentText = mixHex(accent, theme === 'dark' ? '#ffffff' : '#000000', theme === 'dark' ? 0.35 : 0.45);
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-strong', strong);
  root.style.setProperty('--accent-ink', accentInk(accent));
  root.style.setProperty('--accent-soft', `rgba(${rgb.join(', ')}, ${theme === 'dark' ? 0.12 : 0.14})`);
  root.style.setProperty('--accent-text', accentText);
  root.style.setProperty('--focus-ring', `0 0 0 3px rgba(${rgb.join(', ')}, ${theme === 'dark' ? 0.18 : 0.22})`);
}

export function applyAppearance(settings: AppearanceSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.style.colorScheme = settings.theme;

  if (settings.background === 'custom') {
    const backgroundColor = getBackgroundColor(settings);
    root.removeAttribute('data-bg');
    root.style.setProperty('--bg', backgroundColor);
    root.style.setProperty('--bg-subtle', mixHex(backgroundColor, '#000000', 0.08));
    applyPageVariables(root, backgroundColor);
  } else {
    root.style.removeProperty('--bg');
    root.style.removeProperty('--bg-subtle');
    clearPageVariables(root);
    if (settings.background === 'default') root.removeAttribute('data-bg');
    else root.setAttribute('data-bg', settings.background);
  }
  if (settings.design === 'solid') root.removeAttribute('data-design');
  else root.setAttribute('data-design', settings.design);

  if (settings.accent === 'lime') clearAccentVariables(root);
  else applyAccentVariables(root, getAccentColor(settings), settings.theme);

  applySidebarVariables(root, getSidebarColor(settings));
}

export function restoreBaseAppearance(baseTheme: Theme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = baseTheme;
  root.style.colorScheme = baseTheme;
  root.removeAttribute('data-bg');
  root.removeAttribute('data-design');
  root.style.removeProperty('--bg');
  root.style.removeProperty('--bg-subtle');
  clearPageVariables(root);
  clearAccentVariables(root);
  clearSidebarVariables(root);
}
