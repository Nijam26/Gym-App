export type Theme = 'dark' | 'light';

export const BASE_THEME_STORAGE_KEY = 'gymflow.theme';

export function readBaseTheme(): Theme {
  try {
    const stored = window.localStorage.getItem(BASE_THEME_STORAGE_KEY);
    return stored === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}
