import { useTheme } from '../context/ThemeContext';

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
  const { theme } = useTheme();
  if (theme === 'light') {
    return {
      accent: '#65A30D',
      accentSoft: '#D9F99D',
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
    accent: '#A3E635',
    accentSoft: '#4D7C0F',
    secondary: '#60A5FA',
    danger: '#F87171',
    grid: '#2A303A',
    tick: '#8A92A0',
    tooltipBackground: '#20242D',
    tooltipBorder: '#3A414E',
    tooltipText: '#F5F5F5'
  };
}
