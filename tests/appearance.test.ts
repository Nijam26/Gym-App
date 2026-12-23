import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  appearanceStorageKey,
  applyAppearance,
  defaultAppearance,
  getAccentColor,
  getBackgroundColor,
  getSidebarColor,
  mixHex,
  normalizeAppearance,
  restoreBaseAppearance
} from '../src/lib/appearance';

function fakeDocument() {
  const properties = new Map<string, string>();
  const attributes = new Map<string, string>();
  const root = {
    dataset: {} as Record<string, string>,
    style: {
      colorScheme: '',
      setProperty(name: string, value: string) {
        properties.set(name, value);
      },
      removeProperty(name: string) {
        properties.delete(name);
      }
    },
    setAttribute(name: string, value: string) {
      attributes.set(name, value);
    },
    removeAttribute(name: string) {
      attributes.delete(name);
    }
  };
  vi.stubGlobal('document', { documentElement: root } as unknown as Document);
  return { root, properties, attributes };
}

describe('personal appearance preferences', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('normalises saved appearance and rejects unsupported values', () => {
    expect(
      normalizeAppearance(
        {
          theme: 'light',
          accent: 'violet',
          customAccent: '#ABCDEF',
          background: 'ocean',
          customBackground: '#AABBCC',
          design: 'grid',
          sidebar: 'forest',
          customSidebar: '#112233'
        },
        'dark'
      )
    ).toEqual({
      theme: 'light',
      accent: 'violet',
      customAccent: '#abcdef',
      background: 'ocean',
      customBackground: '#aabbcc',
      design: 'grid',
      sidebar: 'forest',
      customSidebar: '#112233'
    });

    expect(
      normalizeAppearance(
        {
          theme: 'neon',
          accent: 'fuchsia',
          customAccent: 'not-a-colour',
          background: 'lava',
          design: 'stripes'
        },
        'light'
      )
    ).toEqual(defaultAppearance('light'));
    expect(normalizeAppearance(null, 'dark')).toEqual(defaultAppearance('dark'));
  });

  it('resolves both preset and custom accent colours', () => {
    expect(getAccentColor(defaultAppearance('dark'))).toBe('#a3e635');
    expect(
      getAccentColor({
        ...defaultAppearance('dark'),
        accent: 'custom',
        customAccent: '#ff8800'
      })
    ).toBe('#ff8800');
  });

  it('resolves theme-aware sidebar colours', () => {
    expect(getSidebarColor(defaultAppearance('dark'))).toBe('#191c23');
    expect(getSidebarColor(defaultAppearance('light'))).toBe('#e8ebf0');
    expect(
      getSidebarColor({
        ...defaultAppearance('dark'),
        sidebar: 'custom',
        customSidebar: '#102030'
      })
    ).toBe('#102030');
  });

  it('resolves custom page background colours', () => {
    expect(getBackgroundColor(defaultAppearance('light'))).toBe('#f3f4f6');
    expect(
      getBackgroundColor({
        ...defaultAppearance('dark'),
        background: 'custom',
        customBackground: '#FF8800'
      })
    ).toBe('#ff8800');
  });

  it('keeps a separate storage key for each user', () => {
    expect(appearanceStorageKey('user-a')).toBe('gymflow.appearance.user-a');
    expect(appearanceStorageKey('user-a')).not.toBe(appearanceStorageKey('user-b'));
  });

  it('mixes accent colours for theme-aware derived colours', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixHex('#a3e635', '#ffffff', 0)).toBe('#a3e635');
    expect(mixHex('#a3e635', '#000000', 1)).toBe('#000000');
  });

  it('applies background, design and custom accent variables to the document', () => {
    const { root, properties, attributes } = fakeDocument();
    applyAppearance({
      theme: 'light',
      accent: 'violet',
      customAccent: '#ff8800',
      background: 'ocean',
      customBackground: '#111318',
      design: 'glow',
      sidebar: 'classic',
      customSidebar: '#191c23'
    });

    expect(root.dataset.theme).toBe('light');
    expect(root.style.colorScheme).toBe('light');
    expect(attributes.get('data-bg')).toBe('ocean');
    expect(attributes.get('data-design')).toBe('glow');
    expect(properties.get('--accent')).toBe('#8b5cf6');
    expect(properties.get('--accent-soft')).toMatch(/^rgba\(/);
    expect(properties.has('--accent-ink')).toBe(true);
    expect(properties.get('--sidebar-bg')).toBe('#e8ebf0');
    expect(properties.get('--sidebar-text')).toBe('#161a21');

    applyAppearance(defaultAppearance('dark'));
    expect(root.dataset.theme).toBe('dark');
    expect(attributes.has('data-bg')).toBe(false);
    expect(attributes.has('data-design')).toBe(false);
    expect(properties.has('--accent')).toBe(false);
    expect(properties.has('--accent-soft')).toBe(false);
    expect(properties.get('--sidebar-bg')).toBe('#191c23');
    expect(properties.get('--sidebar-text')).toBe('#f5f5f5');
  });

  it('adapts sidebar text contrast for custom sidebar colours', () => {
    const { properties } = fakeDocument();
    applyAppearance({
      ...defaultAppearance('dark'),
      sidebar: 'custom',
      customSidebar: '#102030'
    });
    expect(properties.get('--sidebar-bg')).toBe('#102030');
    expect(properties.get('--sidebar-text')).toBe('#f5f5f5');

    applyAppearance({
      ...defaultAppearance('dark'),
      sidebar: 'custom',
      customSidebar: '#f0f0f0'
    });
    expect(properties.get('--sidebar-bg')).toBe('#f0f0f0');
    expect(properties.get('--sidebar-text')).toBe('#161a21');
  });

  it('applies a custom page background and clears it for presets', () => {
    const { properties, attributes } = fakeDocument();
    applyAppearance({
      ...defaultAppearance('dark'),
      background: 'custom',
      customBackground: '#f0f0f0'
    });
    expect(attributes.has('data-bg')).toBe(false);
    expect(properties.get('--bg')).toBe('#f0f0f0');
    expect(properties.get('--page-text')).toBe('#161a21');
    expect(properties.get('--page-text-2')).toBeTruthy();
    expect(properties.get('--page-border')).toMatch(/^rgba\(/);
    expect(properties.get('--bg-pattern-line')).toMatch(/^rgba\(/);

    applyAppearance({
      ...defaultAppearance('dark'),
      background: 'ocean'
    });
    expect(properties.has('--bg')).toBe(false);
    expect(properties.has('--page-text')).toBe(false);
    expect(attributes.get('data-bg')).toBe('ocean');
  });

  it('restores the base login theme when a user appearance is removed', () => {
    const { root, properties, attributes } = fakeDocument();
    applyAppearance({
      theme: 'light',
      accent: 'rose',
      customAccent: '#ff8800',
      background: 'plum',
      customBackground: '#111318',
      design: 'dots',
      sidebar: 'ocean',
      customSidebar: '#191c23'
    });
    restoreBaseAppearance('dark');

    expect(root.dataset.theme).toBe('dark');
    expect(root.style.colorScheme).toBe('dark');
    expect(attributes.has('data-bg')).toBe(false);
    expect(attributes.has('data-design')).toBe(false);
    expect(properties.size).toBe(0);
  });
});
