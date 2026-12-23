import { describe, expect, it } from 'vitest';
import {
  calculateDue,
  calculateEndDate,
  calculateTotalPayable,
  getMemberLifecycleStatus,
  getRenewalStartDate,
  getSubscriptionEffectiveStatus,
  pickCurrentSubscription
} from '../src/shared/membership';
import { formatMoney, parseTakaToPaisa, paisaToTakaInput } from '../src/shared/money';

describe('membership calculations', () => {
  it('includes the start day when calculating an inclusive end date', () => {
    expect(calculateEndDate('2026-01-01', 30)).toBe('2026-01-30');
    expect(calculateEndDate('2026-01-01', 1)).toBe('2026-01-01');
    expect(calculateEndDate('2026-02-01', 30)).toBe('2026-03-02');
    expect(() => calculateEndDate('2026-01-01', 0)).toThrow(/at least one day/i);
  });

  it('reproduces the planning document totals and partial payment balance', () => {
    const total = calculateTotalPayable({
      planPricePaisa: 150_000,
      registrationFeePaisa: 20_000,
      discountPaisa: 10_000
    });
    expect(total).toBe(160_000);
    expect(calculateDue(total, 100_000)).toBe(60_000);
    expect(calculateDue(total, 200_000)).toBe(0);
  });

  it('never reports a suspended membership as expired', () => {
    expect(
      getSubscriptionEffectiveStatus(
        { startDate: '2026-01-01', endDate: '2026-01-30', isSuspended: true, cancelledAt: null },
        '2026-12-21'
      )
    ).toBe('suspended');
    expect(
      getSubscriptionEffectiveStatus(
        { startDate: '2026-01-01', endDate: '2026-01-30', isSuspended: false, cancelledAt: null },
        '2026-12-21'
      )
    ).toBe('expired');
  });

  it('distinguishes upcoming, active and cancelled subscriptions', () => {
    expect(
      getSubscriptionEffectiveStatus(
        { startDate: '2026-12-22', endDate: '2027-01-20', isSuspended: false, cancelledAt: null },
        '2026-12-21'
      )
    ).toBe('upcoming');
    expect(
      getSubscriptionEffectiveStatus(
        { startDate: '2026-12-21', endDate: '2026-12-21', isSuspended: false, cancelledAt: null },
        '2026-12-21'
      )
    ).toBe('active');
    expect(
      getSubscriptionEffectiveStatus(
        { startDate: '2026-01-01', endDate: '2026-12-31', isSuspended: false, cancelledAt: '2026-12-01T10:00:00.000Z' },
        '2026-12-21'
      )
    ).toBe('cancelled');
  });

  it('derives member lifecycle with active winning over other states', () => {
    const subscriptions = [
      { startDate: '2025-01-01', endDate: '2025-02-01', isSuspended: false, cancelledAt: null },
      { startDate: '2025-03-01', endDate: '2025-04-01', isSuspended: true, cancelledAt: null },
      { startDate: '2026-12-21', endDate: '2027-01-19', isSuspended: false, cancelledAt: null }
    ];
    expect(getMemberLifecycleStatus(subscriptions, '2026-12-21')).toBe('active');
    expect(getMemberLifecycleStatus(subscriptions.slice(0, 2), '2026-12-21')).toBe('suspended');
    expect(getMemberLifecycleStatus(subscriptions.slice(0, 1), '2026-12-21')).toBe('expired');
    expect(getMemberLifecycleStatus([], '2026-12-21')).toBe('none');
  });

  it('picks the active subscription for the profile and ignores cancelled records', () => {
    const subscriptions = [
      { id: 'old', startDate: '2025-01-01', endDate: '2025-01-30', isSuspended: false, cancelledAt: null },
      { id: 'active', startDate: '2026-12-01', endDate: '2026-12-30', isSuspended: false, cancelledAt: null },
      { id: 'cancel', startDate: '2026-12-21', endDate: '2027-01-19', isSuspended: false, cancelledAt: '2026-12-20T10:00:00.000Z' }
    ];
    expect(pickCurrentSubscription(subscriptions, '2026-12-21')?.id).toBe('active');
  });

  it('starts renewals after the current period, or today when already expired', () => {
    expect(getRenewalStartDate('2026-12-30', '2026-12-21')).toBe('2026-12-31');
    expect(getRenewalStartDate('2026-11-30', '2026-12-21')).toBe('2026-12-21');
    expect(getRenewalStartDate(null, '2026-12-21')).toBe('2026-12-21');
  });
});

describe('money formatting and parsing', () => {
  it('formats whole taka without decimals and partial taka with two decimals', () => {
    expect(formatMoney(150_000)).toBe('৳1,500');
    expect(formatMoney(150_050)).toBe('৳1,500.50');
    expect(formatMoney(-50)).toBe('-৳0.50');
    expect(formatMoney(0)).toBe('৳0');
  });

  it('parses valid taka input into integer paisa and rejects invalid input', () => {
    expect(parseTakaToPaisa('1,500.50')).toBe(150_050);
    expect(parseTakaToPaisa('৳ 200')).toBe(20_000);
    expect(parseTakaToPaisa('12.345')).toBeNull();
    expect(parseTakaToPaisa('abc')).toBeNull();
    expect(parseTakaToPaisa('')).toBeNull();
    expect(paisaToTakaInput(150_000)).toBe('1500');
    expect(paisaToTakaInput(150_050)).toBe('1500.50');
  });
});
