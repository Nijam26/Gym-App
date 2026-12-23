import { eachDayOfInterval, format, parseISO } from 'date-fns';
import { getDb } from '../database/connection';
import { getSettings } from '../database/helpers';
import { AppError } from '../errors';
import type {
  DashboardData,
  DashboardKpis,
  ExpenseView,
  MembershipGrowthPoint,
  OutstandingRow,
  PaymentView,
  ReportCategoryPoint,
  ReportDailyPoint,
  ReportData,
  ReportMethodPoint,
  ReportMonthlyPoint,
  ReportRange,
  ReportSummary,
  RevenuePoint,
  SubscriptionView,
  UpcomingExpiry
} from '../../shared/types';
import type { PaymentMethod } from '../../shared/constants';
import {
  addDaysToDate,
  daysBetween,
  formatDate,
  parseDateOnly,
  toDateInput,
  todayISO,
  lastNMonthKeys,
  monthShortLabel
} from '../../shared/dates';
import { formatMoney } from '../../shared/money';
import { isExpiringSoon } from '../../shared/membership';
import { loadAttendanceViews, loadPaymentViews, loadSubscriptionViews } from './queries';
import { listExpenses } from './expense.service';

function localDateOfTimestamp(value: string): string {
  return toDateInput(parseISO(value));
}

export function buildUpcomingExpiries(
  subscriptions: readonly SubscriptionView[],
  reminderDays: number,
  today: string = todayISO()
): UpcomingExpiry[] {
  const windowEnd = addDaysToDate(today, reminderDays);
  return subscriptions
    .filter(
      (subscription) =>
        subscription.status === 'active' && subscription.endDate >= today && subscription.endDate <= windowEnd
    )
    .map((subscription) => ({
      subscriptionId: subscription.id,
      memberId: subscription.memberId,
      memberName: subscription.memberName,
      memberCode: subscription.memberCode,
      planName: subscription.planName,
      endDate: subscription.endDate,
      daysLeft: daysBetween(today, subscription.endDate),
      duePaisa: subscription.duePaisa,
      status: subscription.status
    }))
    .sort((a, b) => a.endDate.localeCompare(b.endDate) || a.memberName.localeCompare(b.memberName));
}

export function getDashboardData(): DashboardData {
  const db = getDb();
  const today = todayISO();
  const settings = getSettings(db);
  const subscriptions = loadSubscriptionViews(db, { today });
  const outstanding = subscriptions.filter((subscription) => subscription.status !== 'cancelled' && subscription.duePaisa > 0);
  const outstandingMembers = new Set(outstanding.map((subscription) => subscription.memberId));
  const upcoming = buildUpcomingExpiries(subscriptions, settings.reminderDays, today);
  const monthly = getMonthlySeries(db, lastNMonthKeys(6));

  const { activeMembers } = db
    .prepare(
      `SELECT COUNT(DISTINCT member_id) AS activeMembers
       FROM member_subscriptions
       WHERE cancelled_at IS NULL AND is_suspended = 0 AND start_date <= ? AND end_date >= ?`
    )
    .get(today, today) as { activeMembers: number };
  const attendance = db
    .prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN check_out_at IS NULL THEN 1 ELSE 0 END), 0) AS inside
       FROM attendance WHERE attendance_date = ?`
    )
    .get(today) as { total: number; inside: number };
  const collection = db
    .prepare(
      `SELECT COALESCE(SUM(amount_paisa), 0) AS total, COUNT(*) AS count
       FROM payments WHERE status = 'completed' AND date(paid_at, 'localtime') = ?`
    )
    .get(today) as { total: number; count: number };
  const growth = getMembershipGrowth(db, lastNMonthKeys(6));

  const kpis: DashboardKpis = {
    activeMembers,
    todayCheckIns: attendance.total,
    currentlyInGym: attendance.inside,
    todayCollectionPaisa: collection.total,
    todayPaymentCount: collection.count,
    outstandingDuesPaisa: outstanding.reduce((sum, subscription) => sum + subscription.duePaisa, 0),
    outstandingMembersCount: outstandingMembers.size,
    upcomingExpiryCount: upcoming.length
  };

  return {
    kpis,
    revenueSeries: monthly.revenue,
    membershipGrowth: growth,
    upcomingExpiries: upcoming.slice(0, 6),
    recentPayments: loadPaymentViews(db, { limit: 5 }),
    recentAttendance: loadAttendanceViews(db, { date: today, limit: 5 })
  };
}

function getMonthlySeries(db = getDb(), monthKeys: string[]): { revenue: RevenuePoint[] } {
  const firstMonth = monthKeys[0];
  if (!firstMonth) return { revenue: [] };
  const startDate = `${firstMonth}-01`;
  const collectionRows = db
    .prepare(
      `SELECT substr(date(paid_at, 'localtime'), 1, 7) AS month, SUM(amount_paisa) AS total
       FROM payments WHERE status = 'completed' AND date(paid_at, 'localtime') >= ?
       GROUP BY month`
    )
    .all(startDate) as Array<{ month: string; total: number }>;
  const billedRows = db
    .prepare(
      `SELECT substr(date(created_at, 'localtime'), 1, 7) AS month, SUM(total_payable_paisa) AS total
       FROM member_subscriptions WHERE date(created_at, 'localtime') >= ?
       GROUP BY month`
    )
    .all(startDate) as Array<{ month: string; total: number }>;
  const expenseRows = db
    .prepare(
      `SELECT substr(expense_date, 1, 7) AS month, SUM(amount_paisa) AS total
       FROM expenses WHERE expense_date >= ? GROUP BY month`
    )
    .all(startDate) as Array<{ month: string; total: number }>;
  const collected = new Map(collectionRows.map((row) => [row.month, row.total]));
  const billed = new Map(billedRows.map((row) => [row.month, row.total]));
  const expenses = new Map(expenseRows.map((row) => [row.month, row.total]));
  return {
    revenue: monthKeys.map((month) => ({
      month,
      label: monthShortLabel(month),
      collectedPaisa: collected.get(month) ?? 0,
      billedPaisa: billed.get(month) ?? 0,
      expensesPaisa: expenses.get(month) ?? 0
    }))
  };
}

function getMembershipGrowth(db = getDb(), monthKeys: string[]): MembershipGrowthPoint[] {
  const firstMonth = monthKeys[0];
  if (!firstMonth) return [];
  const rows = db
    .prepare(
      `SELECT substr(joined_at, 1, 7) AS month, COUNT(*) AS count
       FROM members WHERE joined_at >= ? GROUP BY month`
    )
    .all(`${firstMonth}-01`) as Array<{ month: string; count: number }>;
  const counts = new Map(rows.map((row) => [row.month, row.count]));
  return monthKeys.map((month) => ({
    month,
    label: monthShortLabel(month),
    newMembers: counts.get(month) ?? 0
  }));
}

export function getReportData(range: ReportRange): ReportData {
  const db = getDb();
  if (daysBetween(range.from, range.to) > 731) {
    throw new AppError('Choose a report range of two years or less.', 'RANGE_TOO_LARGE');
  }
  const today = todayISO();
  const settings = getSettings(db);
  const payments = loadPaymentViews(db, { from: range.from, to: range.to });
  const expenses = listExpenses({ from: range.from, to: range.to });
  const allSubscriptions = loadSubscriptionViews(db, { today });
  const allAttendance = loadAttendanceViews(db, { from: range.from, to: range.to });
  const memberRows = db
    .prepare('SELECT id, full_name, member_code, phone, joined_at FROM members WHERE joined_at BETWEEN ? AND ?')
    .all(range.from, range.to) as Array<{ id: string; full_name: string; member_code: string; phone: string; joined_at: string }>;
  const newMemberIds = new Set(memberRows.map((row) => row.id));
  const salesInRange = allSubscriptions.filter((subscription) => {
    const saleDate = localDateOfTimestamp(subscription.createdAt);
    return saleDate >= range.from && saleDate <= range.to;
  });
  const outstandingRows: OutstandingRow[] = allSubscriptions
    .filter((subscription) => subscription.status !== 'cancelled' && subscription.duePaisa > 0)
    .map((subscription) => ({
      memberId: subscription.memberId,
      memberName: subscription.memberName,
      memberCode: subscription.memberCode,
      phone: (db.prepare('SELECT phone FROM members WHERE id = ?').get(subscription.memberId) as { phone: string }).phone,
      subscriptionId: subscription.id,
      planName: subscription.planName,
      endDate: subscription.endDate,
      totalPayablePaisa: subscription.totalPayablePaisa,
      paidPaisa: subscription.paidPaisa,
      duePaisa: subscription.duePaisa,
      status: subscription.status
    }))
    .sort((a, b) => b.duePaisa - a.duePaisa || a.memberName.localeCompare(b.memberName));
  const outstandingMembers = new Set(outstandingRows.map((row) => row.memberId));
  const expiries = buildUpcomingExpiries(allSubscriptions, settings.reminderDays, today);

  const days = eachDayOfInterval({ start: parseDateOnly(range.from), end: parseDateOnly(range.to) });
  const collectedByDay = new Map<string, number>();
  for (const payment of payments) {
    const date = localDateOfTimestamp(payment.paidAt);
    collectedByDay.set(date, (collectedByDay.get(date) ?? 0) + payment.amountPaisa);
  }
  const billedByDay = new Map<string, number>();
  for (const sale of salesInRange) {
    const date = localDateOfTimestamp(sale.createdAt);
    billedByDay.set(date, (billedByDay.get(date) ?? 0) + sale.totalPayablePaisa);
  }
  const expensesByDay = new Map<string, number>();
  for (const expense of expenses) {
    expensesByDay.set(expense.expenseDate, (expensesByDay.get(expense.expenseDate) ?? 0) + expense.amountPaisa);
  }
  const daily: ReportDailyPoint[] = days.map((day) => {
    const date = format(day, 'yyyy-MM-dd');
    return {
      date,
      collectedPaisa: collectedByDay.get(date) ?? 0,
      billedPaisa: billedByDay.get(date) ?? 0,
      expensesPaisa: expensesByDay.get(date) ?? 0
    };
  });

  const monthKeys = Array.from(new Set(days.map((day) => format(day, 'yyyy-MM'))));
  const monthly: ReportMonthlyPoint[] = monthKeys.map((month) => {
    const points = daily.filter((point) => point.date.startsWith(month));
    const collectedPaisa = points.reduce((sum, point) => sum + point.collectedPaisa, 0);
    const billedPaisa = points.reduce((sum, point) => sum + point.billedPaisa, 0);
    const expensesPaisa = points.reduce((sum, point) => sum + point.expensesPaisa, 0);
    return {
      month,
      label: format(parseISO(`${month}-01T00:00:00`), 'MMM yyyy'),
      collectedPaisa,
      billedPaisa,
      expensesPaisa,
      netPaisa: collectedPaisa - expensesPaisa
    };
  });

  const methodMap = new Map<PaymentMethod, { amountPaisa: number; count: number }>();
  for (const payment of payments) {
    const current = methodMap.get(payment.method) ?? { amountPaisa: 0, count: 0 };
    current.amountPaisa += payment.amountPaisa;
    current.count += 1;
    methodMap.set(payment.method, current);
  }
  const methods: ReportMethodPoint[] = Array.from(methodMap.entries()).map(([method, value]) => ({
    method,
    amountPaisa: value.amountPaisa,
    count: value.count
  }));

  const categoryMap = new Map<string, ReportCategoryPoint>();
  for (const expense of expenses) {
    const current = categoryMap.get(expense.categoryId) ?? {
      categoryId: expense.categoryId,
      categoryName: expense.categoryName,
      amountPaisa: 0
    };
    current.amountPaisa += expense.amountPaisa;
    categoryMap.set(expense.categoryId, current);
  }
  const expensesByCategory = Array.from(categoryMap.values()).sort((a, b) => b.amountPaisa - a.amountPaisa);

  const growthRows = db
    .prepare(
      `SELECT substr(joined_at, 1, 7) AS month, COUNT(*) AS count FROM members
       WHERE joined_at >= ? AND joined_at <= ? GROUP BY month`
    )
    .all(range.from, range.to) as Array<{ month: string; count: number }>;
  const growthMap = new Map(growthRows.map((row) => [row.month, row.count]));
  const membershipGrowth: MembershipGrowthPoint[] = monthKeys.map((month) => ({
    month,
    label: monthShortLabel(month),
    newMembers: growthMap.get(month) ?? 0
  }));

  const attendanceByDay = new Map<string, { checkIns: number; checkOuts: number }>();
  for (const record of allAttendance) {
    const current = attendanceByDay.get(record.date) ?? { checkIns: 0, checkOuts: 0 };
    current.checkIns += 1;
    if (record.checkOutAt) current.checkOuts += 1;
    attendanceByDay.set(record.date, current);
  }
  const attendance = days.map((day) => {
    const date = format(day, 'yyyy-MM-dd');
    const value = attendanceByDay.get(date);
    return { date, checkIns: value?.checkIns ?? 0, checkOuts: value?.checkOuts ?? 0 };
  });

  const collectedPaisa = payments.reduce((sum, payment) => sum + payment.amountPaisa, 0);
  const billedPaisa = salesInRange.reduce((sum, sale) => sum + sale.totalPayablePaisa, 0);
  const expensesPaisa = expenses.reduce((sum, expense) => sum + expense.amountPaisa, 0);
  const summary: ReportSummary = {
    collectedPaisa,
    paymentCount: payments.length,
    billedPaisa,
    expensesPaisa,
    netPaisa: collectedPaisa - expensesPaisa,
    newMembers: newMemberIds.size,
    newSubscriptions: salesInRange.length,
    attendanceCount: allAttendance.length,
    outstandingPaisa: outstandingRows.reduce((sum, row) => sum + row.duePaisa, 0),
    outstandingMembersCount: outstandingMembers.size
  };

  return {
    range,
    summary,
    daily,
    monthly,
    methods,
    expensesByCategory,
    membershipGrowth,
    expiries,
    outstanding: outstandingRows,
    attendance,
    payments,
    expenses
  };
}

export function describeReportSummary(summary: ReportSummary): string {
  return `Collected ${formatMoney(summary.collectedPaisa)} across ${summary.paymentCount} payments; expenses ${formatMoney(summary.expensesPaisa)}.`;
}

export type { ExpenseView, PaymentView };
