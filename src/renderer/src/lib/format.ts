import type { MemberLifecycleStatus, SubscriptionEffectiveStatus } from '@shared/membership';
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from '@shared/constants';
import { format } from 'date-fns';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'accent';

export const MEMBER_STATUS_META: Record<MemberLifecycleStatus, { label: string; tone: Tone }> = {
  active: { label: 'Active', tone: 'success' },
  expired: { label: 'Expired', tone: 'danger' },
  suspended: { label: 'Suspended', tone: 'warning' },
  upcoming: { label: 'Upcoming', tone: 'info' },
  none: { label: 'No plan', tone: 'neutral' }
};

export const SUBSCRIPTION_STATUS_META: Record<SubscriptionEffectiveStatus, { label: string; tone: Tone }> = {
  active: { label: 'Active', tone: 'success' },
  upcoming: { label: 'Upcoming', tone: 'info' },
  expired: { label: 'Expired', tone: 'danger' },
  suspended: { label: 'Suspended', tone: 'warning' },
  cancelled: { label: 'Cancelled', tone: 'neutral' }
};

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function durationLabel(days: number): string {
  if (days === 1) return '1 day';
  if (days === 30) return '30 days · 1 month';
  if (days === 90) return '90 days · 3 months';
  if (days === 180) return '180 days · 6 months';
  if (days === 365) return '365 days · 1 year';
  return `${days} days`;
}

export function compactDuration(days: number): string {
  if (days === 30) return 'Monthly';
  if (days === 90) return 'Quarterly';
  if (days === 180) return 'Half-yearly';
  if (days === 365 || days === 366) return 'Annual';
  if (days === 1) return '1 day';
  if (days % 30 === 0) return `${days / 30} months`;
  return `${days} days`;
}

export function paymentMethodLabel(method: PaymentMethod): string {
  return PAYMENT_METHOD_LABELS[method];
}

export function memberStatusMeta(status: MemberLifecycleStatus | undefined): { label: string; tone: Tone } {
  return MEMBER_STATUS_META[status ?? 'none'];
}

export function localDateTimeInput(date: Date = new Date()): string {
  return format(date, "yyyy-MM-dd'T'HH:mm");
}

export function localDateInput(date: Date = new Date()): string {
  return format(date, 'yyyy-MM-dd');
}

export function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function monthLabelFromKey(key: string): string {
  if (!/^\d{4}-\d{2}$/.test(key)) return key;
  return format(new Date(`${key}-01T00:00:00`), 'MMMM yyyy');
}

export function formatCompactMoney(amountPaisa: number): string {
  const taka = amountPaisa / 100;
  return `৳${taka.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 })}`;
}
