import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';
import { readBaseTheme, type Theme } from '../lib/theme';
import {
  applyAppearance,
  defaultAppearance,
  getAccentColor,
  loadAppearance,
  restoreBaseAppearance,
  saveAppearance,
  type AppearanceSettings
} from '../lib/appearance';

interface AppearanceContextValue {
  appearance: AppearanceSettings;
  accentColor: string;
  updateAppearance: (patch: Partial<AppearanceSettings>) => void;
  resetAppearance: () => void;
}

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

export function AppearanceProvider({ userId, children }: { userId: string; children: ReactNode }): ReactNode {
  const baseThemeRef = useRef<Theme>(readBaseTheme());
  const [appearance, setAppearance] = useState<AppearanceSettings>(() =>
    loadAppearance(userId, baseThemeRef.current)
  );

  useEffect(() => {
    applyAppearance(appearance);
    saveAppearance(userId, appearance);
  }, [appearance, userId]);

  useEffect(() => {
    return () => restoreBaseAppearance(baseThemeRef.current);
  }, []);

  const updateAppearance = useCallback((patch: Partial<AppearanceSettings>) => {
    setAppearance((current) => ({ ...current, ...patch }));
  }, []);

  const resetAppearance = useCallback(() => {
    setAppearance(defaultAppearance(baseThemeRef.current));
  }, []);

  const accentColor = getAccentColor(appearance);
  const value = useMemo(
    () => ({ appearance, accentColor, updateAppearance, resetAppearance }),
    [appearance, accentColor, updateAppearance, resetAppearance]
  );

  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance(): AppearanceContextValue {
  const context = useContext(AppearanceContext);
  if (!context) throw new Error('useAppearance must be used inside AppearanceProvider');
  return context;
}
