import type { Theme } from './theme';

export type AccentId = 'lime' | 'emerald' | 'sky' | 'violet' | 'rose' | 'amber' | 'teal';
export type AccentChoice = AccentId | 'custom';
export type BackgroundId = 'default' | 'ocean' | 'forest' | 'sand' | 'plum';
export type BackgroundDesign = 'solid' | 'glow' | 'grid' | 'dots';

export interface AppearanceSettings {
  theme: Theme;
  accent: AccentChoice;
  customAccent: string;
  background: BackgroundId;
  design: BackgroundDesign;
}

export const DEFAULT_CUSTOM_ACCENT = '#a3e635';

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

const ACCENT_IDS = new Set<string>(ACCENT_PRESETS.map((preset) => preset.id));
const BACKGROUND_IDS = new Set<string>(BACKGROUND_PRESETS.map((preset) => preset.id));
const DESIGN_IDS = new Set<string>(DESIGN_PRESETS.map((preset) => preset.id));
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

export function defaultAppearance(theme: Theme): AppearanceSettings {
  return {
    theme,
    accent: 'lime',
    customAccent: DEFAULT_CUSTOM_ACCENT,
    background: 'default',
    design: 'solid'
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
  const background =
    typeof record.background === 'string' && BACKGROUND_IDS.has(record.background)
      ? (record.background as BackgroundId)
      : fallback.background;
  const design =
    typeof record.design === 'string' && DESIGN_IDS.has(record.design)
      ? (record.design as BackgroundDesign)
      : fallback.design;

  return {
    theme,
    accent,
    customAccent: normalizeHex(record.customAccent, fallback.customAccent),
    background,
    design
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

function clearAccentVariables(root: HTMLElement): void {
  for (const property of ACCENT_VARIABLES) root.style.removeProperty(property);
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

  if (settings.background === 'default') root.removeAttribute('data-bg');
  else root.setAttribute('data-bg', settings.background);
  if (settings.design === 'solid') root.removeAttribute('data-design');
  else root.setAttribute('data-design', settings.design);

  if (settings.accent === 'lime') clearAccentVariables(root);
  else applyAccentVariables(root, getAccentColor(settings), settings.theme);
}

export function restoreBaseAppearance(baseTheme: Theme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = baseTheme;
  root.style.colorScheme = baseTheme;
  root.removeAttribute('data-bg');
  root.removeAttribute('data-design');
  clearAccentVariables(root);
}
