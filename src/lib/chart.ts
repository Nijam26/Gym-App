import { useAppearance } from '../context/AppearanceContext';
import { mixHex } from './appearance';

export interface ChartColors {
  accent: string;
  accentSoft: string;
  secondary: string;
  danger: string;
  grid: string;
  tick: string;
  tooltipBackground: string;
  tooltipBorder: string;
  tooltipText: string;
}

export function useChartColors(): ChartColors {
  const { appearance, accentColor } = useAppearance();
  const theme = appearance.theme;
  const accent = theme === 'light' ? mixHex(accentColor, '#000000', 0.35) : accentColor;
  const accentSoft =
    theme === 'light' ? mixHex(accentColor, '#ffffff', 0.55) : mixHex(accentColor, '#000000', 0.35);
  if (theme === 'light') {
    return {
      accent,
      accentSoft,
      secondary: '#2563EB',
      danger: '#DC2626',
      grid: '#E5E7EB',
      tick: '#667085',
      tooltipBackground: '#FFFFFF',
      tooltipBorder: '#E2E6EC',
      tooltipText: '#161A21'
    };
  }
  return {
    accent,
    accentSoft,
    secondary: '#60A5FA',
    danger: '#F87171',
    grid: '#2A303A',
    tick: '#8A92A0',
    tooltipBackground: '#20242D',
    tooltipBorder: '#3A414E',
    tooltipText: '#F5F5F5'
  };
}
