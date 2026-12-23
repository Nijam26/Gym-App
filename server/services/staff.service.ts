import { randomUUID } from 'node:crypto';
import { parseISO } from 'date-fns';
import { getDb } from '../database/connection';
import { nowIso, requireRow, writeAudit } from '../database/helpers';
import { AppError } from '../errors';
import type { PaymentMethod } from '../../shared/constants';
import { monthKeyFromDateOnly, monthLabel, toDateInput } from '../../shared/dates';
import { formatMoney } from '../../shared/money';
import type { SalaryPayment, SalaryPaymentInput, StaffInput, StaffMember } from '../../shared/types';
import { insertSystemExpense, STAFF_SALARY_CATEGORY } from './expense.service';

interface StaffRow {
  id: string;
  full_name: string;
  position: string;
  phone: string;
  email: string | null;
  salary_paisa: number;
  hire_date: string;
  status: 'active' | 'inactive';
  notes: string | null;
  created_at: string;
  updated_at: string;
}

function mapStaff(row: StaffRow): StaffMember {
  return {
    id: row.id,
    fullName: row.full_name,
    position: row.position,
    phone: row.phone,
    email: row.email,
    salaryPaisa: row.salary_paisa,
    hireDate: row.hire_date,
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function listStaff(): StaffMember[] {
  const rows = getDb()
    .prepare(
      `SELECT id, full_name, position, phone, email, salary_paisa, hire_date, status, notes, created_at, updated_at
       FROM staff ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, full_name COLLATE NOCASE`
    )
    .all() as StaffRow[];
  return rows.map(mapStaff);
}

export function getStaffMember(staffId: string): StaffMember {
  const row = requireRow(
    getDb()
      .prepare(
        `SELECT id, full_name, position, phone, email, salary_paisa, hire_date, status, notes, created_at, updated_at
         FROM staff WHERE id = ?`
      )
      .get(staffId) as StaffRow | undefined,
    'Staff member'
  );
  return mapStaff(row);
}

export function createStaff(input: StaffInput, userId: string): StaffMember {
  const db = getDb();
  const staffId = randomUUID();
  const run = db.transaction(() => {
    const now = nowIso();
    db.prepare(
      `INSERT INTO staff (id, full_name, position, phone, email, salary_paisa, hire_date, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      staffId,
      input.fullName,
      input.position,
      input.phone,
      input.email ?? null,
      input.salaryPaisa,
      input.hireDate,
      input.status,
      input.notes ?? null,
      now,
      now
    );
    writeAudit(db, {
      userId,
      action: 'staff.create',
      entityType: 'staff',
      entityId: staffId,
      summary: `Added staff member ${input.fullName} (${input.position})`
    });
  });
  run();
  return getStaffMember(staffId);
}

export function updateStaff(staffId: string, input: Partial<StaffInput>, userId: string): StaffMember {
  const db = getDb();
  const run = db.transaction(() => {
    const current = getStaffMember(staffId);
    const next = {
      fullName: input.fullName ?? current.fullName,
      position: input.position ?? current.position,
      phone: input.phone ?? current.phone,
      email: input.email === undefined ? current.email : input.email,
      salaryPaisa: input.salaryPaisa ?? current.salaryPaisa,
      hireDate: input.hireDate ?? current.hireDate,
      status: input.status ?? current.status,
      notes: input.notes === undefined ? current.notes : input.notes
    };
    db.prepare(
      `UPDATE staff SET full_name = ?, position = ?, phone = ?, email = ?, salary_paisa = ?, hire_date = ?, status = ?, notes = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      next.fullName,
      next.position,
      next.phone,
      next.email,
      next.salaryPaisa,
      next.hireDate,
      next.status,
      next.notes,
      nowIso(),
      staffId
    );
    writeAudit(db, {
      userId,
      action: 'staff.update',
      entityType: 'staff',
      entityId: staffId,
      summary: `Updated staff member ${next.fullName}`
    });
  });
  run();
  return getStaffMember(staffId);
}

interface SalaryRow {
  id: string;
  staff_id: string;
  staff_name: string;
  amount_paisa: number;
  period: string;
  paid_at: string;
  method: PaymentMethod;
  notes: string | null;
  expense_id: string | null;
  created_at: string;
  created_by_name: string | null;
}

function mapSalary(row: SalaryRow): SalaryPayment {
  return {
    id: row.id,
    staffId: row.staff_id,
    staffName: row.staff_name,
    amountPaisa: row.amount_paisa,
    period: row.period,
    paidAt: row.paid_at,
    method: row.method,
    notes: row.notes,
    expenseId: row.expense_id,
    createdAt: row.created_at,
    createdByName: row.created_by_name ?? 'System'
  };
}

export function listSalaryPayments(staffId?: string): SalaryPayment[] {
  const rows = getDb()
    .prepare(
      `SELECT sp.id, sp.staff_id, s.full_name AS staff_name, sp.amount_paisa, sp.period, sp.paid_at,
              sp.method, sp.notes, sp.expense_id, sp.created_at, u.full_name AS created_by_name
       FROM salary_payments sp
       JOIN staff s ON s.id = sp.staff_id
       LEFT JOIN users u ON u.id = sp.created_by
       ${staffId ? 'WHERE sp.staff_id = ?' : ''}
       ORDER BY sp.paid_at DESC`
    )
    .all(...(staffId ? [staffId] : [])) as SalaryRow[];
  return rows.map(mapSalary);
}

export function paySalary(input: SalaryPaymentInput, userId: string): SalaryPayment {
  const db = getDb();
  let salaryId = '';
  const run = db.transaction(() => {
    const staff = requireRow(
      db.prepare('SELECT id, full_name, status FROM staff WHERE id = ?').get(input.staffId) as
        | { id: string; full_name: string; status: string }
        | undefined,
      'Staff member'
    );
    const duplicate = db
      .prepare('SELECT id FROM salary_payments WHERE staff_id = ? AND period = ?')
      .get(input.staffId, input.period) as { id: string } | undefined;
    if (duplicate) {
      throw new AppError(
        `Salary for ${staff.full_name} for ${monthLabel(input.period)} has already been recorded.`,
        'DUPLICATE_SALARY'
      );
    }
    const paidDateObj = new Date(input.paidAt);
    if (Number.isNaN(paidDateObj.getTime())) throw new AppError('The salary payment date is invalid.', 'INVALID_DATETIME');
    const paidAt = paidDateObj.toISOString();
    const paidDate = toDateInput(parseISO(paidAt));
    salaryId = randomUUID();
    const now = nowIso();
    db.prepare(
      `INSERT INTO salary_payments (id, staff_id, amount_paisa, period, paid_at, method, notes, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(salaryId, input.staffId, input.amountPaisa, input.period, paidAt, input.method, input.notes ?? null, userId, now);
    const expenseId = insertSystemExpense(db, {
      categoryName: STAFF_SALARY_CATEGORY,
      description: `Salary — ${staff.full_name} (${monthLabel(input.period)})`,
      amountPaisa: input.amountPaisa,
      expenseDate: paidDate,
      paymentMethod: input.method,
      referenceNumber: `SAL-${input.period}-${staff.id.slice(0, 6).toUpperCase()}`,
      notes: input.notes ?? null,
      sourceType: 'salary',
      sourceId: salaryId,
      userId
    });
    db.prepare('UPDATE salary_payments SET expense_id = ? WHERE id = ?').run(expenseId, salaryId);
    writeAudit(db, {
      userId,
      action: 'salary.pay',
      entityType: 'salary_payment',
      entityId: salaryId,
      summary: `Paid salary ${formatMoney(input.amountPaisa)} to ${staff.full_name} for ${monthLabel(input.period)}`
    });
  });
  run();
  return listSalaryPayments(input.staffId).find((payment) => payment.id === salaryId)!;
}

export function defaultSalaryPeriod(): string {
  return monthKeyFromDateOnly(new Date().toISOString().slice(0, 10));
}
