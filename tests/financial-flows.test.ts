import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, openDatabase } from '../src/main/database/connection';
import { createOwner, createTestPlan } from './helpers';
import { createMember, getMemberDetail } from '../src/main/services/member.service';
import { createSubscription, suspendSubscription, resumeSubscription, cancelSubscription } from '../src/main/services/subscription.service';
import { createPayment, listPayments } from '../src/main/services/payment.service';
import { checkIn, checkOut } from '../src/main/services/attendance.service';
import { getDashboardData, getReportData } from '../src/main/services/report.service';
import { addDaysToDate, todayISO } from '../src/shared/dates';
import { calculateEndDate } from '../src/shared/membership';
import type { MemberDetail, SessionUser } from '../src/shared/types';

let owner: SessionUser;

function newMember(name: string, phone: string): MemberDetail {
  return createMember(
    {
      fullName: name,
      phone,
      email: `${name.toLowerCase().replaceAll(' ', '.')}@example.com`
    },
    owner.id
  );
}

beforeEach(() => {
  closeDatabase();
  openDatabase(':memory:');
  owner = createOwner();
});

afterEach(() => {
  closeDatabase();
});

describe('membership and payment lifecycle', () => {
  it('sells a membership with an initial partial payment and preserves history', () => {
    const plan = createTestPlan();
    const member = newMember('Ayesha Rahman', '01710000001');
    const today = todayISO();
    const subscription = createSubscription(
      {
        memberId: member.id,
        planId: plan.id,
        startDate: today,
        discountPaisa: 10_000,
        initialPayment: { amountPaisa: 100_000, method: 'cash' },
        idempotencyKey: 'sale-key-0001'
      },
      owner.id
    );

    expect(subscription.totalPayablePaisa).toBe(160_000);
    expect(subscription.paidPaisa).toBe(100_000);
    expect(subscription.duePaisa).toBe(60_000);
    expect(subscription.endDate).toBe(calculateEndDate(today, 30));
    expect(subscription.status).toBe('active');

    const payments = listPayments({ memberId: member.id });
    expect(payments).toHaveLength(1);
    expect(payments[0]?.amountPaisa).toBe(100_000);
    expect(payments[0]?.allocations).toHaveLength(1);
    expect(payments[0]?.allocations[0]?.amountPaisa).toBe(100_000);

    const detail = getMemberDetail(member.id);
    expect(detail.outstandingPaisa).toBe(60_000);
    expect(detail.totalPaidPaisa).toBe(100_000);
    expect(detail.status).toBe('active');
    expect(detail.subscriptions).toHaveLength(1);
  });

  it('is idempotent for retried sales and rejects overlapping memberships', () => {
    const plan = createTestPlan();
    const member = newMember('Imran Hossain', '01710000002');
    const input = {
      memberId: member.id,
      planId: plan.id,
      startDate: todayISO(),
      initialPayment: { amountPaisa: 50_000, method: 'cash' as const },
      idempotencyKey: 'sale-key-retry-01'
    };
    const first = createSubscription(input, owner.id);
    const retry = createSubscription(input, owner.id);
    expect(retry.id).toBe(first.id);
    expect(listPayments({ memberId: member.id })).toHaveLength(1);

    expect(() =>
      createSubscription(
        {
          memberId: member.id,
          planId: plan.id,
          startDate: todayISO(),
          idempotencyKey: 'sale-key-overlap-01'
        },
        owner.id
      )
    ).toThrow(/already has a membership covering/i);
  });

  it('renews into a new record and never overwrites the old subscription', () => {
    const plan = createTestPlan();
    const member = newMember('Nusrat Jahan', '01710000003');
    const first = createSubscription(
      { memberId: member.id, planId: plan.id, startDate: todayISO(), idempotencyKey: 'renew-key-first' },
      owner.id
    );
    const renewalStart = addDaysToDate(first.endDate, 1);
    const renewal = createSubscription(
      { memberId: member.id, planId: plan.id, startDate: renewalStart, idempotencyKey: 'renew-key-second' },
      owner.id
    );
    expect(renewal.id).not.toBe(first.id);
    expect(renewal.startDate).toBe(renewalStart);
    expect(renewal.status).toBe('upcoming');
    expect(renewal.planPricePaisa).toBe(plan.pricePaisa);
    const detail = getMemberDetail(member.id);
    expect(detail.subscriptions).toHaveLength(2);
    expect(detail.subscriptions.map((subscription) => subscription.id)).toEqual(
      expect.arrayContaining([first.id, renewal.id])
    );
    expect(detail.outstandingPaisa).toBe(first.duePaisa + renewal.duePaisa);
    expect(detail.status).toBe('active');
  });

  it('allocates payments across memberships and enforces dues, sums and idempotency', () => {
    const plan = createTestPlan();
    const member = newMember('Sabbir Ahmed', '01710000004');
    const first = createSubscription(
      {
        memberId: member.id,
        planId: plan.id,
        startDate: todayISO(),
        registrationFeePaisa: 0,
        initialPayment: { amountPaisa: 100_000, method: 'cash' },
        idempotencyKey: 'pay-key-first'
      },
      owner.id
    );
    const second = createSubscription(
      {
        memberId: member.id,
        planId: plan.id,
        startDate: addDaysToDate(first.endDate, 1),
        registrationFeePaisa: 0,
        idempotencyKey: 'pay-key-second'
      },
      owner.id
    );
    expect(first.duePaisa).toBe(50_000);
    expect(second.duePaisa).toBe(150_000);

    const split = createPayment(
      {
        memberId: member.id,
        amountPaisa: 19_000,
        method: 'mobile',
        allocations: [
          { subscriptionId: first.id, amountPaisa: 10_000 },
          { subscriptionId: second.id, amountPaisa: 9_000 }
        ],
        idempotencyKey: 'pay-key-split-01'
      },
      owner.id
    );
    expect(split.allocations).toHaveLength(2);
    let detail = getMemberDetail(member.id);
    expect(detail.subscriptions.find((item) => item.id === first.id)?.duePaisa).toBe(40_000);
    expect(detail.subscriptions.find((item) => item.id === second.id)?.duePaisa).toBe(141_000);
    expect(detail.outstandingPaisa).toBe(181_000);
    expect(detail.totalPaidPaisa).toBe(119_000);

    const retry = createPayment(
      {
        memberId: member.id,
        amountPaisa: 19_000,
        method: 'mobile',
        allocations: [
          { subscriptionId: first.id, amountPaisa: 10_000 },
          { subscriptionId: second.id, amountPaisa: 9_000 }
        ],
        idempotencyKey: 'pay-key-split-01'
      },
      owner.id
    );
    expect(retry.id).toBe(split.id);
    expect(listPayments({ memberId: member.id })).toHaveLength(2);

    expect(() =>
      createPayment(
        {
          memberId: member.id,
          amountPaisa: 40_001,
          method: 'cash',
          allocations: [{ subscriptionId: first.id, amountPaisa: 40_001 }],
          idempotencyKey: 'pay-key-overdue'
        },
        owner.id
      )
    ).toThrow(/exceeds its outstanding due/i);

    expect(() =>
      createPayment(
        {
          memberId: member.id,
          amountPaisa: 40_000,
          method: 'cash',
          allocations: [{ subscriptionId: first.id, amountPaisa: 20_000 }],
          idempotencyKey: 'pay-key-mismatch'
        },
        owner.id
      )
    ).toThrow(/must add up/i);

    const settle = createPayment(
      {
        memberId: member.id,
        amountPaisa: 40_000,
        method: 'bank',
        referenceNumber: 'BANK-001',
        allocations: [{ subscriptionId: first.id, amountPaisa: 40_000 }],
        idempotencyKey: 'pay-key-settle'
      },
      owner.id
    );
    expect(settle.amountPaisa).toBe(40_000);
    detail = getMemberDetail(member.id);
    expect(detail.subscriptions.find((item) => item.id === first.id)?.duePaisa).toBe(0);
    expect(detail.outstandingPaisa).toBe(141_000);
  });

  it('keeps plan prices as snapshots on existing subscriptions', () => {
    const plan = createTestPlan();
    const member = newMember('Tanvir Alam', '01710000005');
    const subscription = createSubscription(
      { memberId: member.id, planId: plan.id, startDate: todayISO(), idempotencyKey: 'snapshot-key-001' },
      owner.id
    );
    const updatedPlan = createTestPlan({ name: 'Monthly Plus', pricePaisa: 200_000 });
    const other = newMember('Rafiq Hasan', '01710000006');
    const newSubscription = createSubscription(
      { memberId: other.id, planId: updatedPlan.id, startDate: todayISO(), idempotencyKey: 'snapshot-key-002' },
      owner.id
    );
    expect(getMemberDetail(member.id).subscriptions[0]?.planPricePaisa).toBe(plan.pricePaisa);
    expect(subscription.totalPayablePaisa).toBe(170_000);
    expect(newSubscription.totalPayablePaisa).toBe(220_000);
  });

  it('handles suspension precedence, overdue balance and cancellation rules', () => {
    const plan = createTestPlan();
    const member = newMember('Farhana Islam', '01710000007');
    const subscription = createSubscription(
      { memberId: member.id, planId: plan.id, startDate: todayISO(), idempotencyKey: 'suspend-key-001' },
      owner.id
    );
    const suspended = suspendSubscription({ subscriptionId: subscription.id, reason: 'Member travelling' }, owner.id);
    expect(suspended.status).toBe('suspended');
    expect(getMemberDetail(member.id).status).toBe('suspended');
    expect(() => suspendSubscription({ subscriptionId: subscription.id, reason: 'Again' }, owner.id)).toThrow(/already suspended/i);

    expect(() =>
      cancelSubscription({ subscriptionId: subscription.id, reason: 'Left the city' }, owner.id)
    ).toThrow(/outstanding/i);
    const resumed = resumeSubscription(subscription.id, owner.id);
    expect(resumed.status).toBe('active');

    createPayment(
      {
        memberId: member.id,
        amountPaisa: subscription.totalPayablePaisa,
        method: 'cash',
        allocations: [{ subscriptionId: subscription.id, amountPaisa: subscription.totalPayablePaisa }],
        idempotencyKey: 'suspend-key-settle'
      },
      owner.id
    );
    const cancelled = cancelSubscription({ subscriptionId: subscription.id, reason: 'Left the city' }, owner.id);
    expect(cancelled.status).toBe('cancelled');
    expect(getMemberDetail(member.id).status).toBe('none');
  });
});

describe('attendance and actual cash reporting', () => {
  it('records one check-in per member per day and allows check-out', () => {
    const plan = createTestPlan();
    const member = newMember('Jahid Khan', '01710000008');
    createSubscription(
      {
        memberId: member.id,
        planId: plan.id,
        startDate: todayISO(),
        initialPayment: { amountPaisa: 50_000, method: 'cash' },
        idempotencyKey: 'attendance-key-001'
      },
      owner.id
    );
    const result = checkIn({ memberId: member.id }, owner.id);
    expect(result.warning).toBeNull();
    expect(result.record.memberStatus).toBe('active');
    expect(() => checkIn({ memberId: member.id }, owner.id)).toThrow(/already checked in/i);
    const checkedOut = checkOut(result.record.id, owner.id);
    expect(checkedOut.checkOutAt).not.toBeNull();
    expect(() => checkOut(result.record.id, owner.id)).toThrow(/already been checked out/i);
  });

  it('warns but checks in a member whose membership has expired', () => {
    const plan = createTestPlan();
    const member = newMember('Shafiq Chowdhury', '01710000009');
    const expired = createSubscription(
      {
        memberId: member.id,
        planId: plan.id,
        startDate: addDaysToDate(todayISO(), -60),
        idempotencyKey: 'attendance-key-expired'
      },
      owner.id
    );
    expect(expired.status).toBe('expired');
    const result = checkIn({ memberId: member.id }, owner.id);
    expect(result.warning).toMatch(/expired/i);
    expect(result.record.memberStatus).toBe('expired');
  });

  it("reports today's collection as cash actually received, not the amount billed", () => {
    const plan = createTestPlan();
    const member = newMember('Mahmudul Hasan', '01710000010');
    const subscription = createSubscription(
      {
        memberId: member.id,
        planId: plan.id,
        startDate: todayISO(),
        initialPayment: { amountPaisa: 50_000, method: 'cash' },
        idempotencyKey: 'report-key-001'
      },
      owner.id
    );
    const dashboard = getDashboardData();
    expect(dashboard.kpis.todayCollectionPaisa).toBe(50_000);
    expect(dashboard.kpis.todayPaymentCount).toBe(1);
    expect(dashboard.kpis.activeMembers).toBe(1);
    expect(dashboard.kpis.outstandingDuesPaisa).toBe(subscription.duePaisa);
    expect(dashboard.kpis.outstandingMembersCount).toBe(1);
    expect(dashboard.recentPayments[0]?.amountPaisa).toBe(50_000);

    const report = getReportData({ from: todayISO(), to: todayISO() });
    expect(report.summary.collectedPaisa).toBe(50_000);
    expect(report.summary.billedPaisa).toBe(subscription.totalPayablePaisa);
    expect(report.summary.netPaisa).toBe(50_000);
    expect(report.summary.outstandingPaisa).toBe(subscription.duePaisa);
    expect(report.summary.newMembers).toBe(1);
    expect(report.summary.newSubscriptions).toBe(1);
    expect(report.payments).toHaveLength(1);
  });
});
