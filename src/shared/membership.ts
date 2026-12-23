import { addDaysToDate, daysBetween, maxDate, todayISO } from './dates';

export type SubscriptionEffectiveStatus = 'active' | 'upcoming' | 'expired' | 'suspended' | 'cancelled';
export type MemberLifecycleStatus = 'active' | 'expired' | 'suspended' | 'upcoming' | 'none';

export interface SubscriptionLifecycleInput {
  startDate: string;
  endDate: string;
  isSuspended: boolean;
  cancelledAt?: string | null;
}

export interface SubscriptionMoneyInput {
  planPricePaisa: number;
  registrationFeePaisa: number;
  discountPaisa: number;
}

/**
 * A duration of N days covers the start date plus N - 1 further days, so a
 * 30-day monthly plan started on 1 January ends on 30 January (inclusive).
 */
export function calculateEndDate(startDate: string, durationDays: number): string {
  if (!Number.isInteger(durationDays) || durationDays < 1) {
    throw new RangeError('Membership duration must be at least one day.');
  }
  return addDaysToDate(startDate, durationDays - 1);
}

export function calculateTotalPayable(input: SubscriptionMoneyInput): number {
  const { planPricePaisa, registrationFeePaisa, discountPaisa } = input;
  return Math.max(0, planPricePaisa + registrationFeePaisa - discountPaisa);
}

export function calculateDue(totalPayablePaisa: number, paidPaisa: number): number {
  return Math.max(0, totalPayablePaisa - paidPaisa);
}

/**
 * Order matters: a suspended membership is never reported as expired, even
 * after its end date, and a future start date is an upcoming membership.
 */
export function getSubscriptionEffectiveStatus(
  subscription: SubscriptionLifecycleInput,
  today: string = todayISO()
): SubscriptionEffectiveStatus {
  if (subscription.cancelledAt) return 'cancelled';
  if (subscription.isSuspended) return 'suspended';
  if (subscription.startDate > today) return 'upcoming';
  if (subscription.endDate < today) return 'expired';
  return 'active';
}

export function getMemberLifecycleStatus(
  subscriptions: readonly SubscriptionLifecycleInput[],
  today: string = todayISO()
): MemberLifecycleStatus {
  const statuses = subscriptions.map((subscription) => getSubscriptionEffectiveStatus(subscription, today));
  if (statuses.includes('active')) return 'active';
  if (statuses.includes('suspended')) return 'suspended';
  if (statuses.includes('upcoming')) return 'upcoming';
  if (statuses.includes('expired')) return 'expired';
  return 'none';
}

/**
 * Picks the membership to show on a member profile. An active membership wins,
 * then a suspended one, then the next upcoming membership, then the most
 * recently expired one.
 */
export function pickCurrentSubscription<T extends SubscriptionLifecycleInput>(
  subscriptions: readonly T[],
  today: string = todayISO()
): T | null {
  const rank: Record<SubscriptionEffectiveStatus, number> = {
    active: 0,
    suspended: 1,
    upcoming: 2,
    expired: 3,
    cancelled: 9
  };
  let best: T | null = null;
  let bestStatus: SubscriptionEffectiveStatus | null = null;
  for (const subscription of subscriptions) {
    const status = getSubscriptionEffectiveStatus(subscription, today);
    if (status === 'cancelled') continue;
    if (!best || !bestStatus) {
      best = subscription;
      bestStatus = status;
      continue;
    }
    if (rank[status] < rank[bestStatus]) {
      best = subscription;
      bestStatus = status;
    } else if (rank[status] === rank[bestStatus]) {
      const better =
        status === 'upcoming'
          ? subscription.startDate < best.startDate
          : subscription.endDate > best.endDate ||
            (subscription.endDate === best.endDate && subscription.startDate > best.startDate);
      if (better) best = subscription;
    }
  }
  return best;
}

/**
 * The natural start date for a renewal is the day after the current
 * membership ends. If that date is in the past, the renewal starts today.
 */
export function getRenewalStartDate(currentEndDate: string | null | undefined, today: string = todayISO()): string {
  if (!currentEndDate) return today;
  return maxDate(today, addDaysToDate(currentEndDate, 1));
}

export function daysUntilExpiry(endDate: string, today: string = todayISO()): number {
  return daysBetween(today, endDate);
}

export function isExpiringSoon(endDate: string, reminderDays: number, today: string = todayISO()): boolean {
  const days = daysUntilExpiry(endDate, today);
  return days >= 0 && days <= reminderDays;
}
