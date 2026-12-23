import { randomUUID } from 'node:crypto';
import { getDb } from '../database/connection';
import { nowIso, requireRow, writeAudit } from '../database/helpers';
import { AppError } from '../errors';
import { addDaysToDate, formatDate, todayISO } from '../../shared/dates';
import { calculateDue, calculateEndDate, calculateTotalPayable, isExpiringSoon } from '../../shared/membership';
import { formatMoney } from '../../shared/money';
import type {
  CancelSubscriptionInput,
  InitialPaymentInput,
  SubscriptionCreateInput,
  SubscriptionListFilters,
  SubscriptionView,
  SuspendSubscriptionInput
} from '../../shared/types';
import { getMemberRow } from './member.service';
import { getSubscriptionViewById, loadSubscriptionViews } from './queries';
import { createPayment, recordPaymentWithinTransaction } from './payment.service';

const STATUS_ORDER: Record<SubscriptionView['status'], number> = {
  active: 0,
  upcoming: 1,
  suspended: 2,
  expired: 3,
  cancelled: 4
};

export function listSubscriptions(filters: SubscriptionListFilters = {}): SubscriptionView[] {
  const db = getDb();
  const today = todayISO();
  let list = loadSubscriptionViews(db, { today });
  if (filters.memberId) list = list.filter((subscription) => subscription.memberId === filters.memberId);
  if (filters.planId && filters.planId !== 'all') {
    list = list.filter((subscription) => subscription.planId === filters.planId);
  }
  if (filters.status && filters.status !== 'all') {
    list = list.filter((subscription) => subscription.status === filters.status);
  }
  if (filters.expiringWithinDays !== undefined) {
    list = list.filter(
      (subscription) =>
        subscription.status === 'active' && isExpiringSoon(subscription.endDate, filters.expiringWithinDays ?? 0, today)
    );
  }
  if (filters.q) {
    const q = filters.q.toLowerCase();
    list = list.filter(
      (subscription) =>
        subscription.memberName.toLowerCase().includes(q) ||
        subscription.memberCode.toLowerCase().includes(q) ||
        subscription.planName.toLowerCase().includes(q)
    );
  }
  list.sort((a, b) => {
    const status = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (status !== 0) return status;
    if (a.status === 'upcoming') return a.startDate.localeCompare(b.startDate);
    return a.endDate.localeCompare(b.endDate) || b.createdAt.localeCompare(a.createdAt);
  });
  return list;
}

export function getSubscription(subscriptionId: string): SubscriptionView {
  const view = getSubscriptionViewById(getDb(), subscriptionId);
  if (!view) throw new AppError('Membership not found.', 'NOT_FOUND');
  return view;
}

function initialPaymentInput(
  payment: InitialPaymentInput,
  key: string
): {
  idempotencyKey: string;
  amountPaisa: number;
  method: InitialPaymentInput['method'];
  referenceNumber: string | null;
  paidAt: string | undefined;
  notes: string | null;
} {
  return {
    idempotencyKey: key,
    amountPaisa: payment.amountPaisa,
    method: payment.method,
    referenceNumber: payment.referenceNumber ?? null,
    paidAt: payment.paidAt,
    notes: payment.notes ?? null
  };
}

export function createSubscription(input: SubscriptionCreateInput, userId: string): SubscriptionView {
  const db = getDb();
  let createdId = '';
  const run = db.transaction(() => {
    const existing = db
      .prepare('SELECT id FROM member_subscriptions WHERE idempotency_key = ?')
      .get(input.idempotencyKey) as { id: string } | undefined;
    if (existing) {
      createdId = existing.id;
      return;
    }

    const member = getMemberRow(input.memberId);
    const plan = requireRow(
      db.prepare(
        `SELECT id, name, duration_days, price_paisa, registration_fee_paisa, is_active
         FROM membership_plans WHERE id = ?`
      ).get(input.planId) as
        | {
            id: string;
            name: string;
            duration_days: number;
            price_paisa: number;
            registration_fee_paisa: number;
            is_active: number;
          }
        | undefined,
      'Membership plan'
    );
    if (plan.is_active !== 1) {
      throw new AppError('This membership plan is inactive. Choose an active plan or enable this plan first.', 'PLAN_INACTIVE');
    }

    const registrationFeePaisa = input.registrationFeePaisa ?? plan.registration_fee_paisa;
    const discountPaisa = input.discountPaisa ?? 0;
    if (registrationFeePaisa < 0 || discountPaisa < 0) {
      throw new AppError('Fees and discounts cannot be negative.', 'INVALID_AMOUNT');
    }
    if (discountPaisa > plan.price_paisa + registrationFeePaisa) {
      throw new AppError('The discount cannot be greater than the plan price plus registration fee.', 'DISCOUNT_TOO_LARGE');
    }
    const endDate = calculateEndDate(input.startDate, plan.duration_days);

    const overlap = db
      .prepare(
        `SELECT id, start_date, end_date FROM member_subscriptions
         WHERE member_id = ? AND cancelled_at IS NULL AND start_date <= ? AND end_date >= ?
         LIMIT 1`
      )
      .get(input.memberId, endDate, input.startDate) as { id: string; start_date: string; end_date: string } | undefined;
    if (overlap) {
      throw new AppError(
        `${member.full_name} already has a membership covering ${formatDate(overlap.start_date)} to ${formatDate(overlap.end_date)}. Resume, cancel or choose a non-overlapping start date.`,
        'SUBSCRIPTION_OVERLAP'
      );
    }

    const totalPayablePaisa = calculateTotalPayable({
      planPricePaisa: plan.price_paisa,
      registrationFeePaisa,
      discountPaisa
    });
    if (input.initialPayment && input.initialPayment.amountPaisa > totalPayablePaisa) {
      throw new AppError(
        `The initial payment cannot be more than the total payable (${formatMoney(totalPayablePaisa)}).`,
        'PAYMENT_EXCEEDS_TOTAL'
      );
    }

    const subscriptionId = randomUUID();
    const now = nowIso();
    db.prepare(
      `INSERT INTO member_subscriptions (
        id, member_id, plan_id, start_date, end_date, duration_days,
        plan_price_paisa, registration_fee_paisa, discount_paisa, total_payable_paisa,
        is_suspended, notes, idempotency_key, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`
    ).run(
      subscriptionId,
      input.memberId,
      input.planId,
      input.startDate,
      endDate,
      plan.duration_days,
      plan.price_paisa,
      registrationFeePaisa,
      discountPaisa,
      totalPayablePaisa,
      input.notes ?? null,
      input.idempotencyKey,
      userId,
      now,
      now
    );
    writeAudit(db, {
      userId,
      action: 'subscription.create',
      entityType: 'member_subscription',
      entityId: subscriptionId,
      summary: `Sold ${plan.name} membership to ${member.full_name} (${formatDate(input.startDate)} – ${formatDate(endDate)})`,
      details: { totalPayablePaisa, discountPaisa, registrationFeePaisa }
    });

    if (input.initialPayment) {
      const payment = initialPaymentInput(input.initialPayment, `subscription:${input.idempotencyKey}`);
      recordPaymentWithinTransaction(
        db,
        {
          memberId: input.memberId,
          amountPaisa: payment.amountPaisa,
          method: payment.method,
          referenceNumber: payment.referenceNumber,
          paidAt: payment.paidAt,
          notes: payment.notes,
          allocations: [{ subscriptionId, amountPaisa: payment.amountPaisa }],
          idempotencyKey: payment.idempotencyKey
        },
        userId
      );
    }
    createdId = subscriptionId;
  });
  run();
  return getSubscription(createdId);
}

export function suspendSubscription(input: SuspendSubscriptionInput, userId: string): SubscriptionView {
  const db = getDb();
  const run = db.transaction(() => {
    const subscription = getSubscription(input.subscriptionId);
    if (subscription.status === 'cancelled') throw new AppError('A cancelled membership cannot be suspended.', 'SUBSCRIPTION_CANCELLED');
    if (subscription.isSuspended) throw new AppError('This membership is already suspended.', 'ALREADY_SUSPENDED');
    const now = nowIso();
    db.prepare(
      'UPDATE member_subscriptions SET is_suspended = 1, suspended_at = ?, suspension_reason = ?, updated_at = ? WHERE id = ?'
    ).run(now, input.reason, now, input.subscriptionId);
    writeAudit(db, {
      userId,
      action: 'subscription.suspend',
      entityType: 'member_subscription',
      entityId: input.subscriptionId,
      summary: `Suspended ${subscription.planName} for ${subscription.memberName}`,
      details: { reason: input.reason }
    });
  });
  run();
  return getSubscription(input.subscriptionId);
}

export function resumeSubscription(subscriptionId: string, userId: string): SubscriptionView {
  const db = getDb();
  const run = db.transaction(() => {
    const subscription = getSubscription(subscriptionId);
    if (subscription.status === 'cancelled') throw new AppError('A cancelled membership cannot be resumed.', 'SUBSCRIPTION_CANCELLED');
    if (!subscription.isSuspended) throw new AppError('This membership is not suspended.', 'NOT_SUSPENDED');
    const now = nowIso();
    db.prepare(
      'UPDATE member_subscriptions SET is_suspended = 0, suspended_at = NULL, suspension_reason = NULL, updated_at = ? WHERE id = ?'
    ).run(now, subscriptionId);
    writeAudit(db, {
      userId,
      action: 'subscription.resume',
      entityType: 'member_subscription',
      entityId: subscriptionId,
      summary: `Resumed ${subscription.planName} for ${subscription.memberName}`
    });
  });
  run();
  return getSubscription(subscriptionId);
}

export function cancelSubscription(input: CancelSubscriptionInput, userId: string): SubscriptionView {
  const db = getDb();
  const run = db.transaction(() => {
    const subscription = getSubscription(input.subscriptionId);
    if (subscription.status === 'cancelled') throw new AppError('This membership is already cancelled.', 'ALREADY_CANCELLED');
    if (subscription.duePaisa > 0) {
      throw new AppError(
        `This membership still has ${formatMoney(subscription.duePaisa)} outstanding. Settle or adjust the balance before cancelling.`,
        'OUTSTANDING_DUES'
      );
    }
    const now = nowIso();
    db.prepare(
      `UPDATE member_subscriptions SET cancelled_at = ?, is_suspended = 0, suspended_at = NULL,
        suspension_reason = ?, updated_at = ? WHERE id = ?`
    ).run(now, input.reason, now, input.subscriptionId);
    writeAudit(db, {
      userId,
      action: 'subscription.cancel',
      entityType: 'member_subscription',
      entityId: input.subscriptionId,
      summary: `Cancelled ${subscription.planName} for ${subscription.memberName}`,
      details: { reason: input.reason }
    });
  });
  run();
  return getSubscription(input.subscriptionId);
}

export function getSuggestedRenewalStart(currentEndDate: string | null, today: string = todayISO()): string {
  if (!currentEndDate) return today;
  return currentEndDate < today ? today : addDaysToDate(currentEndDate, 1);
}

export type { InitialPaymentInput };
