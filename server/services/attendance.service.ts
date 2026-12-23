import { randomUUID } from 'node:crypto';
import { getDb } from '../database/connection';
import { nowIso, writeAudit } from '../database/helpers';
import { AppError } from '../errors';
import { formatDate, formatTime, todayISO } from '../../shared/dates';
import type { MemberLifecycleStatus } from '../../shared/membership';
import type {
  AttendanceCheckInResult,
  AttendanceFilters,
  AttendanceView
} from '../../shared/types';
import { getMemberRow } from './member.service';
import { buildMemberSnapshots, emptyMemberSnapshot, getAttendanceViewById, loadAttendanceViews, loadSubscriptionViews } from './queries';

export function listAttendance(filters: AttendanceFilters = {}): AttendanceView[] {
  const db = getDb();
  const hasSelector = Boolean(filters.date || filters.from || filters.to || filters.memberId);
  const query = {
    ...filters,
    date: !hasSelector ? todayISO() : filters.date
  };
  return loadAttendanceViews(db, query);
}

function warningForStatus(status: MemberLifecycleStatus, endDate: string | null, startDate: string | null): string | null {
  switch (status) {
    case 'active':
      return null;
    case 'suspended':
      return 'Membership is suspended. The check-in was recorded with a warning.';
    case 'expired':
      return endDate
        ? `Membership expired on ${formatDate(endDate)}. The check-in was recorded with a warning.`
        : 'Membership has expired. The check-in was recorded with a warning.';
    case 'upcoming':
      return startDate
        ? `Membership starts on ${formatDate(startDate)}. The check-in was recorded with a warning.`
        : 'Membership has not started yet. The check-in was recorded with a warning.';
    case 'none':
    default:
      return 'No membership plan on file. The check-in was recorded with a warning.';
  }
}

export function checkIn(input: { memberId: string; notes?: string | null }, userId: string): AttendanceCheckInResult {
  const db = getDb();
  const now = nowIso();
  const date = todayISO();
  const run = db.transaction((): string => {
    const member = getMemberRow(input.memberId);
    const existing = db
      .prepare('SELECT id, check_in_at FROM attendance WHERE member_id = ? AND attendance_date = ?')
      .get(input.memberId, date) as { id: string; check_in_at: string } | undefined;
    if (existing) {
      throw new AppError(
        `${member.full_name} already checked in today at ${formatTime(existing.check_in_at)}.`,
        'DUPLICATE_ATTENDANCE'
      );
    }
    const attendanceId = randomUUID();
    db.prepare(
      `INSERT INTO attendance (id, member_id, attendance_date, check_in_at, notes, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(attendanceId, input.memberId, date, now, input.notes ?? null, userId, now);
    writeAudit(db, {
      userId,
      action: 'attendance.check_in',
      entityType: 'attendance',
      entityId: attendanceId,
      summary: `${member.full_name} checked in`
    });
    return attendanceId;
  });
  const attendanceId = run();
  const record = getAttendanceViewById(db, attendanceId);
  if (!record) throw new AppError('Attendance record not found after check-in.', 'NOT_FOUND');
  const snapshot =
    buildMemberSnapshots(loadSubscriptionViews(db, { memberId: input.memberId })).get(input.memberId) ?? emptyMemberSnapshot();
  return {
    record,
    warning: warningForStatus(
      snapshot.status,
      snapshot.currentSubscription?.endDate ?? null,
      snapshot.currentSubscription?.startDate ?? null
    )
  };
}

export function checkOut(attendanceId: string, userId: string): AttendanceView {
  const db = getDb();
  const run = db.transaction(() => {
    const row = db
      .prepare(
        `SELECT a.id, a.check_out_at, m.full_name AS member_name
         FROM attendance a JOIN members m ON m.id = a.member_id WHERE a.id = ?`
      )
      .get(attendanceId) as { id: string; check_out_at: string | null; member_name: string } | undefined;
    if (!row) throw new AppError('Attendance record not found.', 'NOT_FOUND');
    if (row.check_out_at) throw new AppError('This visit has already been checked out.', 'ALREADY_CHECKED_OUT');
    const now = nowIso();
    db.prepare('UPDATE attendance SET check_out_at = ? WHERE id = ?').run(now, attendanceId);
    writeAudit(db, {
      userId,
      action: 'attendance.check_out',
      entityType: 'attendance',
      entityId: attendanceId,
      summary: `${row.member_name} checked out`
    });
  });
  run();
  const view = getAttendanceViewById(db, attendanceId);
  if (!view) throw new AppError('Attendance record not found.', 'NOT_FOUND');
  return view;
}
