import type Database from 'better-sqlite3';
import type {
  AttendanceView,
  PaymentView,
  SubscriptionView
} from '../../shared/types';
import {
  getMemberLifecycleStatus,
  getSubscriptionEffectiveStatus,
  pickCurrentSubscription,
  type MemberLifecycleStatus
} from '../../shared/membership';
import type { PaymentMethod } from '../../shared/constants';
import { todayISO } from '../../shared/dates';
import { sqlLikeTerm } from '../database/helpers';

interface SubscriptionRow {
  id: string;
  member_id: string;
  member_name: string;
  member_code: string;
  plan_id: string;
  plan_name: string;
  start_date: string;
  end_date: string;
  duration_days: number;
  plan_price_paisa: number;
  registration_fee_paisa: number;
  discount_paisa: number;
  total_payable_paisa: number;
  paid_paisa: number;
  is_suspended: number;
  suspended_at: string | null;
  suspension_reason: string | null;
  cancelled_at: string | null;
  notes: string | null;
  created_at: string;
}

function mapSubscription(row: SubscriptionRow, today: string): SubscriptionView {
  const status = getSubscriptionEffectiveStatus(
    {
      startDate: row.start_date,
      endDate: row.end_date,
      isSuspended: row.is_suspended === 1,
      cancelledAt: row.cancelled_at
    },
    today
  );
  const paid = row.paid_paisa ?? 0;
  return {
    id: row.id,
    memberId: row.member_id,
    memberName: row.member_name,
    memberCode: row.member_code,
    planId: row.plan_id,
    planName: row.plan_name,
    startDate: row.start_date,
    endDate: row.end_date,
    durationDays: row.duration_days,
    planPricePaisa: row.plan_price_paisa,
    registrationFeePaisa: row.registration_fee_paisa,
    discountPaisa: row.discount_paisa,
    totalPayablePaisa: row.total_payable_paisa,
    paidPaisa: paid,
    duePaisa: Math.max(0, row.total_payable_paisa - paid),
    status,
    isSuspended: row.is_suspended === 1,
    suspendedAt: row.suspended_at,
    suspensionReason: row.suspension_reason,
    cancelledAt: row.cancelled_at,
    notes: row.notes,
    createdAt: row.created_at
  };
}

const SUBSCRIPTION_SELECT = `
  SELECT
    s.id, s.member_id, m.full_name AS member_name, m.member_code,
    s.plan_id, p.name AS plan_name, s.start_date, s.end_date, s.duration_days,
    s.plan_price_paisa, s.registration_fee_paisa, s.discount_paisa,
    s.total_payable_paisa,
    COALESCE((
      SELECT SUM(pa.amount_paisa)
      FROM payment_allocations pa
      JOIN payments pay ON pay.id = pa.payment_id
      WHERE pa.subscription_id = s.id AND pay.status = 'completed'
    ), 0) AS paid_paisa,
    s.is_suspended, s.suspended_at, s.suspension_reason, s.cancelled_at,
    s.notes, s.created_at
  FROM member_subscriptions s
  JOIN members m ON m.id = s.member_id
  JOIN membership_plans p ON p.id = s.plan_id
`;

export function loadSubscriptionViews(
  db: Database.Database,
  options: { memberId?: string; today?: string } = {}
): SubscriptionView[] {
  const today = options.today ?? todayISO();
  const rows = options.memberId
    ? (db
        .prepare(`${SUBSCRIPTION_SELECT} WHERE s.member_id = ? ORDER BY s.created_at DESC, s.end_date DESC`)
        .all(options.memberId) as SubscriptionRow[])
    : (db.prepare(`${SUBSCRIPTION_SELECT} ORDER BY s.created_at DESC, s.end_date DESC`).all() as SubscriptionRow[]);
  return rows.map((row) => mapSubscription(row, today));
}

export function getSubscriptionViewById(
  db: Database.Database,
  id: string,
  today: string = todayISO()
): SubscriptionView | null {
  const row = db.prepare(`${SUBSCRIPTION_SELECT} WHERE s.id = ?`).get(id) as SubscriptionRow | undefined;
  return row ? mapSubscription(row, today) : null;
}

export interface MemberSnapshot {
  status: MemberLifecycleStatus;
  currentSubscription: SubscriptionView | null;
  outstandingPaisa: number;
  totalPaidPaisa: number;
}

/**
 * Builds member-level membership summaries from a single subscription list.
 * Callers should pass the same `today` used for the subscription view.
 */
export function buildMemberSnapshots(subscriptions: readonly SubscriptionView[]): Map<string, MemberSnapshot> {
  const byMember = new Map<string, SubscriptionView[]>();
  for (const subscription of subscriptions) {
    const list = byMember.get(subscription.memberId);
    if (list) list.push(subscription);
    else byMember.set(subscription.memberId, [subscription]);
  }
  const snapshots = new Map<string, MemberSnapshot>();
  for (const [memberId, list] of byMember) {
    const activeList = list.filter((subscription) => subscription.status !== 'cancelled');
    snapshots.set(memberId, {
      status: getMemberLifecycleStatus(list),
      currentSubscription: pickCurrentSubscription(list),
      outstandingPaisa: activeList.reduce((sum, subscription) => sum + subscription.duePaisa, 0),
      totalPaidPaisa: activeList.reduce((sum, subscription) => sum + subscription.paidPaisa, 0)
    });
  }
  return snapshots;
}

export function emptyMemberSnapshot(): MemberSnapshot {
  return { status: 'none', currentSubscription: null, outstandingPaisa: 0, totalPaidPaisa: 0 };
}

interface PaymentRow {
  id: string;
  receipt_number: string;
  member_id: string;
  member_name: string;
  member_code: string;
  amount_paisa: number;
  method: PaymentMethod;
  reference_number: string | null;
  paid_at: string;
  notes: string | null;
  created_at: string;
  created_by_name: string | null;
}

interface AllocationRow {
  id: string;
  payment_id: string;
  subscription_id: string;
  plan_name: string;
  start_date: string;
  end_date: string;
  amount_paisa: number;
}

export interface PaymentQuery {
  id?: string;
  memberId?: string;
  q?: string;
  method?: PaymentMethod | 'all';
  from?: string;
  to?: string;
  limit?: number;
}

export function loadPaymentViews(db: Database.Database, query: PaymentQuery = {}): PaymentView[] {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (query.id) {
    conditions.push('p.id = ?');
    params.push(query.id);
  }
  if (query.memberId) {
    conditions.push('p.member_id = ?');
    params.push(query.memberId);
  }
  if (query.method && query.method !== 'all') {
    conditions.push('p.method = ?');
    params.push(query.method);
  }
  if (query.from) {
    conditions.push("date(p.paid_at, 'localtime') >= ?");
    params.push(query.from);
  }
  if (query.to) {
    conditions.push("date(p.paid_at, 'localtime') <= ?");
    params.push(query.to);
  }
  if (query.q) {
    conditions.push(
      "(m.full_name LIKE ? ESCAPE '\\' OR m.member_code LIKE ? ESCAPE '\\' OR p.receipt_number LIKE ? ESCAPE '\\' OR COALESCE(p.reference_number, '') LIKE ? ESCAPE '\\')"
    );
    const term = sqlLikeTerm(query.q);
    params.push(term, term, term, term);
  }
  const limitClause = query.limit ? ' LIMIT ?' : '';
  if (query.limit) params.push(query.limit);
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT p.id, p.receipt_number, p.member_id, m.full_name AS member_name, m.member_code,
              p.amount_paisa, p.method, p.reference_number, p.paid_at, p.notes, p.created_at,
              u.full_name AS created_by_name
       FROM payments p
       JOIN members m ON m.id = p.member_id
       LEFT JOIN users u ON u.id = p.created_by
       ${where}
       ORDER BY p.paid_at DESC, p.created_at DESC
       ${limitClause}`
    )
    .all(...params) as PaymentRow[];

  const allocationsByPayment = new Map<string, AllocationRow[]>();
  if (rows.length > 0) {
    const placeholders = rows.map(() => '?').join(', ');
    const allocations = db
      .prepare(
        `SELECT pa.id, pa.payment_id, pa.subscription_id, pl.name AS plan_name, s.start_date, s.end_date, pa.amount_paisa
         FROM payment_allocations pa
         JOIN member_subscriptions s ON s.id = pa.subscription_id
         JOIN membership_plans pl ON pl.id = s.plan_id
         WHERE pa.payment_id IN (${placeholders})
         ORDER BY pa.created_at, pa.id`
      )
      .all(...rows.map((row) => row.id)) as AllocationRow[];
    for (const allocation of allocations) {
      const list = allocationsByPayment.get(allocation.payment_id);
      if (list) list.push(allocation);
      else allocationsByPayment.set(allocation.payment_id, [allocation]);
    }
  }

  return rows.map((row) => ({
    id: row.id,
    receiptNumber: row.receipt_number,
    memberId: row.member_id,
    memberName: row.member_name,
    memberCode: row.member_code,
    amountPaisa: row.amount_paisa,
    method: row.method,
    referenceNumber: row.reference_number,
    paidAt: row.paid_at,
    notes: row.notes,
    status: 'completed',
    createdAt: row.created_at,
    createdByName: row.created_by_name ?? 'System',
    allocations: (allocationsByPayment.get(row.id) ?? []).map((allocation) => ({
      id: allocation.id,
      subscriptionId: allocation.subscription_id,
      planName: allocation.plan_name,
      periodStart: allocation.start_date,
      periodEnd: allocation.end_date,
      amountPaisa: allocation.amount_paisa
    }))
  }));
}

export function getPaymentViewById(db: Database.Database, id: string): PaymentView | null {
  return loadPaymentViews(db, { id })[0] ?? null;
}

interface AttendanceRow {
  id: string;
  member_id: string;
  member_name: string;
  member_code: string;
  attendance_date: string;
  check_in_at: string;
  check_out_at: string | null;
  notes: string | null;
}

export interface AttendanceQuery {
  id?: string;
  date?: string;
  memberId?: string;
  q?: string;
  from?: string;
  to?: string;
  limit?: number;
}

export function loadAttendanceViews(db: Database.Database, query: AttendanceQuery = {}): AttendanceView[] {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (query.id) {
    conditions.push('a.id = ?');
    params.push(query.id);
  }
  if (query.date) {
    conditions.push('a.attendance_date = ?');
    params.push(query.date);
  }
  if (query.memberId) {
    conditions.push('a.member_id = ?');
    params.push(query.memberId);
  }
  if (query.from) {
    conditions.push('a.attendance_date >= ?');
    params.push(query.from);
  }
  if (query.to) {
    conditions.push('a.attendance_date <= ?');
    params.push(query.to);
  }
  if (query.q) {
    const term = sqlLikeTerm(query.q);
    conditions.push("(m.full_name LIKE ? ESCAPE '\\' OR m.member_code LIKE ? ESCAPE '\\' OR m.phone LIKE ? ESCAPE '\\')");
    params.push(term, term, term);
  }
  const limitClause = query.limit ? ' LIMIT ?' : '';
  if (query.limit) params.push(query.limit);
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT a.id, a.member_id, m.full_name AS member_name, m.member_code, a.attendance_date,
              a.check_in_at, a.check_out_at, a.notes
       FROM attendance a
       JOIN members m ON m.id = a.member_id
       ${where}
       ORDER BY a.check_in_at DESC
       ${limitClause}`
    )
    .all(...params) as AttendanceRow[];

  const snapshots = buildMemberSnapshots(loadSubscriptionViews(db));
  return rows.map((row) => {
    const snapshot = snapshots.get(row.member_id);
    return {
      id: row.id,
      memberId: row.member_id,
      memberName: row.member_name,
      memberCode: row.member_code,
      date: row.attendance_date,
      checkInAt: row.check_in_at,
      checkOutAt: row.check_out_at,
      notes: row.notes,
      memberStatus: snapshot?.status ?? 'none',
      membershipEndDate: snapshot?.currentSubscription?.endDate ?? null,
      planName: snapshot?.currentSubscription?.planName ?? null
    };
  });
}

export function getAttendanceViewById(db: Database.Database, id: string): AttendanceView | null {
  return loadAttendanceViews(db, { id })[0] ?? null;
}
