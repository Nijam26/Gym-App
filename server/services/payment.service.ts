import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { getDb } from '../database/connection';
import { nextReceiptNumber, nowIso, requireRow, writeAudit } from '../database/helpers';
import { AppError } from '../errors';
import { parseISO } from 'date-fns';
import { toDateInput } from '../../shared/dates';
import { formatMoney } from '../../shared/money';
import type { PaymentCreateInput, PaymentListFilters, PaymentView } from '../../shared/types';
import { getMemberRow } from './member.service';
import { getPaymentViewById, getSubscriptionViewById, loadPaymentViews } from './queries';

export function listPayments(filters: PaymentListFilters = {}): PaymentView[] {
  return loadPaymentViews(getDb(), filters);
}

export function getPayment(paymentId: string): PaymentView {
  const payment = getPaymentViewById(getDb(), paymentId);
  if (!payment) throw new AppError('Payment not found.', 'NOT_FOUND');
  return payment;
}

export function normaliseTimestamp(value: string | undefined | null, fallback: string = nowIso()): string {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new AppError('The payment date and time are invalid.', 'INVALID_DATETIME');
  return date.toISOString();
}

/**
 * Inserts a payment and its allocations. Must be called inside a transaction.
 * The caller is responsible for the outer transaction so subscription creation
 * and its initial payment commit or roll back together.
 */
export function recordPaymentWithinTransaction(
  db: Database.Database,
  input: PaymentCreateInput,
  userId: string | null
): string {
  const existing = db.prepare('SELECT id FROM payments WHERE idempotency_key = ?').get(input.idempotencyKey) as
    | { id: string }
    | undefined;
  if (existing) return existing.id;

  const member = getMemberRow(input.memberId);
  if (input.allocations.length === 0) {
    throw new AppError('Allocate the payment to at least one membership.', 'PAYMENT_ALLOCATION_REQUIRED');
  }
  const allocationIds = new Set<string>();
  let allocatedTotal = 0;
  for (const allocation of input.allocations) {
    if (allocationIds.has(allocation.subscriptionId)) {
      throw new AppError('A membership can only appear once in a payment.', 'PAYMENT_DUPLICATE_ALLOCATION');
    }
    allocationIds.add(allocation.subscriptionId);
    if (!Number.isInteger(allocation.amountPaisa) || allocation.amountPaisa <= 0) {
      throw new AppError('Each payment allocation must be a positive amount.', 'PAYMENT_ALLOCATION_INVALID');
    }
    allocatedTotal += allocation.amountPaisa;
    const subscription = getSubscriptionViewById(db, allocation.subscriptionId);
    if (!subscription) throw new AppError('The membership being paid for was not found.', 'NOT_FOUND');
    if (subscription.memberId !== input.memberId) {
      throw new AppError('This payment allocation belongs to a different member.', 'PAYMENT_MEMBER_MISMATCH');
    }
    if (subscription.status === 'cancelled') {
      throw new AppError('A cancelled membership cannot receive a payment.', 'SUBSCRIPTION_CANCELLED');
    }
    if (allocation.amountPaisa > subscription.duePaisa) {
      throw new AppError(
        `The allocation for ${subscription.planName} exceeds its outstanding due of ${formatMoney(subscription.duePaisa)}.`,
        'PAYMENT_EXCEEDS_DUE'
      );
    }
  }
  if (allocatedTotal !== input.amountPaisa) {
    throw new AppError(
      `Allocations must add up to the amount received (${formatMoney(input.amountPaisa)}).`,
      'PAYMENT_ALLOCATION_MISMATCH'
    );
  }
  if (input.amountPaisa <= 0) {
    throw new AppError('The payment amount must be greater than zero.', 'PAYMENT_AMOUNT_INVALID');
  }

  const paymentId = randomUUID();
  const now = nowIso();
  const paidAt = normaliseTimestamp(input.paidAt, now);
  const paidDate = toDateInput(parseISO(paidAt));
  const receiptNumber = nextReceiptNumber(db, paidDate);
  db.prepare(
    `INSERT INTO payments (
      id, receipt_number, member_id, amount_paisa, method, reference_number, paid_at, notes, status,
      idempotency_key, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?)`
  ).run(
    paymentId,
    receiptNumber,
    input.memberId,
    input.amountPaisa,
    input.method,
    input.referenceNumber ?? null,
    paidAt,
    input.notes ?? null,
    input.idempotencyKey,
    userId,
    now
  );
  const insertAllocation = db.prepare(
    'INSERT INTO payment_allocations (id, payment_id, subscription_id, amount_paisa, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  for (const allocation of input.allocations) {
    insertAllocation.run(randomUUID(), paymentId, allocation.subscriptionId, allocation.amountPaisa, now);
  }
  writeAudit(db, {
    userId,
    action: 'payment.create',
    entityType: 'payment',
    entityId: paymentId,
    summary: `Received ${formatMoney(input.amountPaisa)} from ${member.full_name} (${receiptNumber})`,
    details: {
      method: input.method,
      allocationCount: input.allocations.length
    }
  });
  return paymentId;
}

export function createPayment(input: PaymentCreateInput, userId: string): PaymentView {
  const db = getDb();
  const run = db.transaction(() => recordPaymentWithinTransaction(db, input, userId));
  const paymentId = run();
  return getPayment(paymentId);
}
