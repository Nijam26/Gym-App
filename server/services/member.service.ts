import { randomUUID } from 'node:crypto';
import { getDb } from '../database/connection';
import { nowIso, requireRow, sqlLikeTerm, writeAudit } from '../database/helpers';
import { nextMemberCode } from '../database/helpers';
import { AppError } from '../errors';
import { todayISO } from '../../shared/dates';
import type {
  MemberCreateInput,
  MemberDetail,
  MemberListFilters,
  MemberListRow,
  MemberRow,
  MemberUpdateInput
} from '../../shared/types';
import type { Gender } from '../../shared/constants';
import {
  buildMemberSnapshots,
  emptyMemberSnapshot,
  loadAttendanceViews,
  loadPaymentViews,
  loadSubscriptionViews
} from './queries';

export interface MemberDbRow {
  id: string;
  member_code: string;
  full_name: string;
  phone: string;
  email: string | null;
  gender: Gender | null;
  date_of_birth: string | null;
  address: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  notes: string | null;
  joined_at: string;
  created_at: string;
  updated_at: string;
}

function mapMember(row: MemberDbRow): MemberRow {
  return {
    id: row.id,
    memberCode: row.member_code,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    gender: row.gender,
    dateOfBirth: row.date_of_birth,
    address: row.address,
    emergencyContactName: row.emergency_contact_name,
    emergencyContactPhone: row.emergency_contact_phone,
    notes: row.notes,
    joinedAt: row.joined_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

const MEMBER_COLUMNS = `
  id, member_code, full_name, phone, email, gender, date_of_birth, address,
  emergency_contact_name, emergency_contact_phone, notes, joined_at, created_at, updated_at
`;

export function getMemberRow(memberId: string): MemberDbRow {
  return requireRow(getDb().prepare(`SELECT ${MEMBER_COLUMNS} FROM members WHERE id = ?`).get(memberId) as MemberDbRow | undefined, 'Member');
}

export function listMembers(filters: MemberListFilters = {}): MemberListRow[] {
  const db = getDb();
  const q = filters.q?.trim();
  let rows: MemberDbRow[];
  if (q) {
    const term = sqlLikeTerm(q);
    rows = db
      .prepare(
        `SELECT ${MEMBER_COLUMNS} FROM members
         WHERE full_name LIKE ? ESCAPE '\\' OR member_code LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' OR COALESCE(email, '') LIKE ? ESCAPE '\\'
         ORDER BY joined_at DESC`
      )
      .all(term, term, term, term) as MemberDbRow[];
  } else {
    rows = db.prepare(`SELECT ${MEMBER_COLUMNS} FROM members ORDER BY joined_at DESC`).all() as MemberDbRow[];
  }

  const snapshots = buildMemberSnapshots(loadSubscriptionViews(db));
  let list: MemberListRow[] = rows.map((row) => {
    const snapshot = snapshots.get(row.id) ?? emptyMemberSnapshot();
    return {
      id: row.id,
      memberCode: row.member_code,
      fullName: row.full_name,
      phone: row.phone,
      email: row.email,
      joinedAt: row.joined_at,
      status: snapshot.status,
      currentSubscriptionId: snapshot.currentSubscription?.id ?? null,
      currentPlanName: snapshot.currentSubscription?.planName ?? null,
      currentEndDate: snapshot.currentSubscription?.endDate ?? null,
      outstandingPaisa: snapshot.outstandingPaisa,
      totalPaidPaisa: snapshot.totalPaidPaisa
    };
  });

  if (filters.status && filters.status !== 'all') {
    list = list.filter((member) => member.status === filters.status);
  }

  const sort = filters.sort ?? 'joined_desc';
  list.sort((a, b) => {
    switch (sort) {
      case 'name':
        return a.fullName.localeCompare(b.fullName, undefined, { sensitivity: 'base' });
      case 'joined_asc':
        return a.joinedAt.localeCompare(b.joinedAt) || a.fullName.localeCompare(b.fullName);
      case 'expiry_asc': {
        if (!a.currentEndDate && !b.currentEndDate) return a.fullName.localeCompare(b.fullName);
        if (!a.currentEndDate) return 1;
        if (!b.currentEndDate) return -1;
        return a.currentEndDate.localeCompare(b.currentEndDate);
      }
      case 'dues_desc':
        return b.outstandingPaisa - a.outstandingPaisa || a.fullName.localeCompare(b.fullName);
      case 'joined_desc':
      default:
        return b.joinedAt.localeCompare(a.joinedAt) || a.fullName.localeCompare(b.fullName);
    }
  });

  return filters.limit ? list.slice(0, filters.limit) : list;
}

export function getMemberDetail(memberId: string): MemberDetail {
  const db = getDb();
  const row = getMemberRow(memberId);
  const today = todayISO();
  const subscriptions = loadSubscriptionViews(db, { memberId, today });
  const snapshots = buildMemberSnapshots(subscriptions);
  const snapshot = snapshots.get(memberId) ?? emptyMemberSnapshot();
  const photo = db
    .prepare('SELECT photo_data, photo_mime FROM members WHERE id = ?')
    .get(memberId) as { photo_data: Buffer | null; photo_mime: string | null } | undefined;
  const photoDataUrl =
    photo?.photo_data && photo.photo_mime
      ? `data:${photo.photo_mime};base64,${Buffer.from(photo.photo_data).toString('base64')}`
      : null;
  return {
    ...mapMember(row),
    photoDataUrl,
    status: snapshot.status,
    currentSubscriptionId: snapshot.currentSubscription?.id ?? null,
    currentSubscription: snapshot.currentSubscription,
    outstandingPaisa: snapshot.outstandingPaisa,
    totalPaidPaisa: snapshot.totalPaidPaisa,
    subscriptions,
    payments: loadPaymentViews(db, { memberId }),
    attendance: loadAttendanceViews(db, { memberId })
  };
}

export function setMemberPhoto(memberId: string, data: Buffer, mimeType: string, userId: string): MemberDetail {
  const db = getDb();
  const run = db.transaction(() => {
    const member = getMemberRow(memberId);
    if (!data || data.length === 0) throw new AppError('The selected photo is empty.', 'INVALID_PHOTO');
    if (!mimeType.startsWith('image/')) throw new AppError('The selected file is not an image.', 'INVALID_PHOTO');
    db.prepare('UPDATE members SET photo_data = ?, photo_mime = ?, updated_at = ? WHERE id = ?').run(
      data,
      mimeType,
      nowIso(),
      memberId
    );
    writeAudit(db, {
      userId,
      action: 'member.photo',
      entityType: 'member',
      entityId: memberId,
      summary: `Updated profile photo for ${member.full_name}`
    });
  });
  run();
  return getMemberDetail(memberId);
}

export function removeMemberPhoto(memberId: string, userId: string): MemberDetail {
  const db = getDb();
  const run = db.transaction(() => {
    const member = getMemberRow(memberId);
    db.prepare('UPDATE members SET photo_data = NULL, photo_mime = NULL, updated_at = ? WHERE id = ?').run(
      nowIso(),
      memberId
    );
    writeAudit(db, {
      userId,
      action: 'member.photo.remove',
      entityType: 'member',
      entityId: memberId,
      summary: `Removed profile photo for ${member.full_name}`
    });
  });
  run();
  return getMemberDetail(memberId);
}

export function createMember(input: MemberCreateInput, userId: string): MemberDetail {
  const db = getDb();
  const memberId = randomUUID();
  const run = db.transaction(() => {
    const duplicate = db
      .prepare('SELECT id FROM members WHERE lower(full_name) = lower(?) AND phone = ?')
      .get(input.fullName, input.phone) as { id: string } | undefined;
    if (duplicate) {
      throw new AppError('A member with this name and phone number already exists.', 'DUPLICATE_MEMBER');
    }
    const now = nowIso();
    db.prepare(
      `INSERT INTO members (
        id, member_code, full_name, phone, email, gender, date_of_birth, address,
        emergency_contact_name, emergency_contact_phone, notes, joined_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      memberId,
      nextMemberCode(db),
      input.fullName,
      input.phone,
      input.email ?? null,
      input.gender ?? null,
      input.dateOfBirth ?? null,
      input.address ?? null,
      input.emergencyContactName ?? null,
      input.emergencyContactPhone ?? null,
      input.notes ?? null,
      input.joinedAt ?? todayISO(),
      now,
      now
    );
    writeAudit(db, {
      userId,
      action: 'member.create',
      entityType: 'member',
      entityId: memberId,
      summary: `Registered member ${input.fullName}`
    });
  });
  run();
  return getMemberDetail(memberId);
}

export function updateMember(memberId: string, input: MemberUpdateInput, userId: string): MemberDetail {
  const db = getDb();
  const run = db.transaction(() => {
    const row = getMemberRow(memberId);
    const next = {
      fullName: input.fullName ?? row.full_name,
      phone: input.phone ?? row.phone,
      email: input.email === undefined ? row.email : input.email,
      gender: input.gender === undefined ? row.gender : input.gender,
      dateOfBirth: input.dateOfBirth === undefined ? row.date_of_birth : input.dateOfBirth,
      address: input.address === undefined ? row.address : input.address,
      emergencyContactName: input.emergencyContactName === undefined ? row.emergency_contact_name : input.emergencyContactName,
      emergencyContactPhone: input.emergencyContactPhone === undefined ? row.emergency_contact_phone : input.emergencyContactPhone,
      notes: input.notes === undefined ? row.notes : input.notes
    };
    if (next.fullName !== row.full_name || next.phone !== row.phone) {
      const duplicate = db
        .prepare('SELECT id FROM members WHERE lower(full_name) = lower(?) AND phone = ? AND id <> ?')
        .get(next.fullName, next.phone, memberId) as { id: string } | undefined;
      if (duplicate) {
        throw new AppError('Another member with this name and phone number already exists.', 'DUPLICATE_MEMBER');
      }
    }
    db.prepare(
      `UPDATE members SET
        full_name = ?, phone = ?, email = ?, gender = ?, date_of_birth = ?, address = ?,
        emergency_contact_name = ?, emergency_contact_phone = ?, notes = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      next.fullName,
      next.phone,
      next.email,
      next.gender,
      next.dateOfBirth,
      next.address,
      next.emergencyContactName,
      next.emergencyContactPhone,
      next.notes,
      nowIso(),
      memberId
    );
    writeAudit(db, {
      userId,
      action: 'member.update',
      entityType: 'member',
      entityId: memberId,
      summary: `Updated member ${next.fullName}`
    });
  });
  run();
  return getMemberDetail(memberId);
}

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function exportMembersCsv(filters: MemberListFilters = {}): string {
  const rows = listMembers(filters);
  const header = [
    'Member ID',
    'Full Name',
    'Phone',
    'Email',
    'Membership Status',
    'Current Plan',
    'Expiry Date',
    'Outstanding (BDT)',
    'Total Paid (BDT)',
    'Joined Date'
  ];
  const lines = rows.map((member) =>
    [
      member.memberCode,
      member.fullName,
      member.phone,
      member.email,
      member.status,
      member.currentPlanName,
      member.currentEndDate,
      (member.outstandingPaisa / 100).toFixed(2),
      (member.totalPaidPaisa / 100).toFixed(2),
      member.joinedAt
    ]
      .map(csvCell)
      .join(',')
  );
  return `\uFEFF${[header.join(','), ...lines].join('\r\n')}\r\n`;
}
