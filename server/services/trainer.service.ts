import { randomUUID } from 'node:crypto';
import { parseISO } from 'date-fns';
import { getDb } from '../database/connection';
import { nowIso, requireRow, writeAudit } from '../database/helpers';
import { AppError } from '../errors';
import type { PaymentMethod } from '../../shared/constants';
import { monthLabel, toDateInput } from '../../shared/dates';
import { formatMoney } from '../../shared/money';
import type {
  TrainerAssignedMember,
  TrainerInput,
  TrainerSchedule,
  TrainerSalaryPayment,
  TrainerSalaryPaymentInput,
  TrainerView
} from '../../shared/types';
import { insertSystemExpense, TRAINER_SALARY_CATEGORY } from './expense.service';

interface TrainerRow {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
  specialization: string;
  salary_paisa: number;
  hire_date: string;
  status: 'active' | 'inactive';
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface ScheduleRow {
  id: string;
  trainer_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
}

interface AssignmentRow {
  assignment_id: string;
  trainer_id: string;
  member_id: string;
  member_name: string;
  member_code: string;
  assigned_at: string;
}

function listTrainerRows(): TrainerRow[] {
  return getDb()
    .prepare(
      `SELECT id, full_name, phone, email, specialization, salary_paisa, hire_date, status, notes, created_at, updated_at
       FROM trainers ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, full_name COLLATE NOCASE`
    )
    .all() as TrainerRow[];
}

function loadSchedules(): Map<string, TrainerSchedule[]> {
  const rows = getDb()
    .prepare('SELECT id, trainer_id, day_of_week, start_time, end_time FROM trainer_schedules ORDER BY day_of_week, start_time')
    .all() as ScheduleRow[];
  const map = new Map<string, TrainerSchedule[]>();
  for (const row of rows) {
    const schedule: TrainerSchedule = {
      id: row.id,
      dayOfWeek: row.day_of_week,
      startTime: row.start_time,
      endTime: row.end_time
    };
    const list = map.get(row.trainer_id);
    if (list) list.push(schedule);
    else map.set(row.trainer_id, [schedule]);
  }
  return map;
}

function loadAssignments(): Map<string, TrainerAssignedMember[]> {
  const rows = getDb()
    .prepare(
      `SELECT ta.id AS assignment_id, ta.trainer_id, ta.member_id, m.full_name AS member_name,
              m.member_code, ta.assigned_at
       FROM trainer_assignments ta JOIN members m ON m.id = ta.member_id
       WHERE ta.unassigned_at IS NULL
       ORDER BY ta.assigned_at DESC`
    )
    .all() as AssignmentRow[];
  const map = new Map<string, TrainerAssignedMember[]>();
  for (const row of rows) {
    const assignment: TrainerAssignedMember = {
      assignmentId: row.assignment_id,
      memberId: row.member_id,
      memberName: row.member_name,
      memberCode: row.member_code,
      assignedAt: row.assigned_at
    };
    const list = map.get(row.trainer_id);
    if (list) list.push(assignment);
    else map.set(row.trainer_id, [assignment]);
  }
  return map;
}

function combine(row: TrainerRow, schedules: Map<string, TrainerSchedule[]>, assignments: Map<string, TrainerAssignedMember[]>): TrainerView {
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    specialization: row.specialization,
    salaryPaisa: row.salary_paisa,
    hireDate: row.hire_date,
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    schedules: schedules.get(row.id) ?? [],
    assignedMembers: assignments.get(row.id) ?? []
  };
}

export function listTrainers(): TrainerView[] {
  const schedules = loadSchedules();
  const assignments = loadAssignments();
  return listTrainerRows().map((row) => combine(row, schedules, assignments));
}

export function getTrainer(trainerId: string): TrainerView {
  const row = requireRow(
    getDb()
      .prepare(
        `SELECT id, full_name, phone, email, specialization, salary_paisa, hire_date, status, notes, created_at, updated_at
         FROM trainers WHERE id = ?`
      )
      .get(trainerId) as TrainerRow | undefined,
    'Trainer'
  );
  return combine(row, loadSchedules(), loadAssignments());
}

function replaceSchedules(trainerId: string, schedules: TrainerInput['schedules']): void {
  const db = getDb();
  db.prepare('DELETE FROM trainer_schedules WHERE trainer_id = ?').run(trainerId);
  const insert = db.prepare(
    'INSERT INTO trainer_schedules (id, trainer_id, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?, ?)'
  );
  for (const schedule of schedules) {
    insert.run(randomUUID(), trainerId, schedule.dayOfWeek, schedule.startTime, schedule.endTime);
  }
}

export function createTrainer(input: TrainerInput, userId: string): TrainerView {
  const db = getDb();
  const trainerId = randomUUID();
  const run = db.transaction(() => {
    const now = nowIso();
    db.prepare(
      `INSERT INTO trainers (id, full_name, phone, email, specialization, salary_paisa, hire_date, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      trainerId,
      input.fullName,
      input.phone,
      input.email ?? null,
      input.specialization,
      input.salaryPaisa,
      input.hireDate,
      input.status,
      input.notes ?? null,
      now,
      now
    );
    replaceSchedules(trainerId, input.schedules);
    writeAudit(db, {
      userId,
      action: 'trainer.create',
      entityType: 'trainer',
      entityId: trainerId,
      summary: `Added trainer ${input.fullName}`
    });
  });
  run();
  return getTrainer(trainerId);
}

export function updateTrainer(trainerId: string, input: Partial<TrainerInput>, userId: string): TrainerView {
  const db = getDb();
  const run = db.transaction(() => {
    const current = requireRow(
      db
        .prepare(
          `SELECT full_name, phone, email, specialization, salary_paisa, hire_date, status, notes
           FROM trainers WHERE id = ?`
        )
        .get(trainerId) as
        | {
            full_name: string;
            phone: string;
            email: string | null;
            specialization: string;
            salary_paisa: number;
            hire_date: string;
            status: 'active' | 'inactive';
            notes: string | null;
          }
        | undefined,
      'Trainer'
    );
    const next = {
      fullName: input.fullName ?? current.full_name,
      phone: input.phone ?? current.phone,
      email: input.email === undefined ? current.email : input.email,
      specialization: input.specialization ?? current.specialization,
      salaryPaisa: input.salaryPaisa ?? current.salary_paisa,
      hireDate: input.hireDate ?? current.hire_date,
      status: input.status ?? current.status,
      notes: input.notes === undefined ? current.notes : input.notes
    };
    db.prepare(
      `UPDATE trainers SET full_name = ?, phone = ?, email = ?, specialization = ?, salary_paisa = ?, hire_date = ?, status = ?, notes = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      next.fullName,
      next.phone,
      next.email,
      next.specialization,
      next.salaryPaisa,
      next.hireDate,
      next.status,
      next.notes,
      nowIso(),
      trainerId
    );
    if (input.schedules !== undefined) replaceSchedules(trainerId, input.schedules);
    writeAudit(db, {
      userId,
      action: 'trainer.update',
      entityType: 'trainer',
      entityId: trainerId,
      summary: `Updated trainer ${next.fullName}`
    });
  });
  run();
  return getTrainer(trainerId);
}

interface TrainerSalaryRow {
  id: string;
  trainer_id: string;
  trainer_name: string;
  amount_paisa: number;
  period: string;
  paid_at: string;
  method: PaymentMethod;
  notes: string | null;
  expense_id: string | null;
  created_at: string;
  created_by_name: string | null;
}

function mapTrainerSalary(row: TrainerSalaryRow): TrainerSalaryPayment {
  return {
    id: row.id,
    trainerId: row.trainer_id,
    trainerName: row.trainer_name,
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

export function listTrainerSalaryPayments(trainerId?: string): TrainerSalaryPayment[] {
  const rows = getDb()
    .prepare(
      `SELECT tsp.id, tsp.trainer_id, t.full_name AS trainer_name, tsp.amount_paisa, tsp.period, tsp.paid_at,
              tsp.method, tsp.notes, tsp.expense_id, tsp.created_at, u.full_name AS created_by_name
       FROM trainer_salary_payments tsp
       JOIN trainers t ON t.id = tsp.trainer_id
       LEFT JOIN users u ON u.id = tsp.created_by
       ${trainerId ? 'WHERE tsp.trainer_id = ?' : ''}
       ORDER BY tsp.paid_at DESC`
    )
    .all(...(trainerId ? [trainerId] : [])) as TrainerSalaryRow[];
  return rows.map(mapTrainerSalary);
}

export function payTrainerSalary(input: TrainerSalaryPaymentInput, userId: string): TrainerSalaryPayment {
  const db = getDb();
  let salaryId = '';
  const run = db.transaction(() => {
    const trainer = requireRow(
      db.prepare('SELECT id, full_name, status FROM trainers WHERE id = ?').get(input.trainerId) as
        | { id: string; full_name: string; status: string }
        | undefined,
      'Trainer'
    );
    const duplicate = db
      .prepare('SELECT id FROM trainer_salary_payments WHERE trainer_id = ? AND period = ?')
      .get(input.trainerId, input.period) as { id: string } | undefined;
    if (duplicate) {
      throw new AppError(
        `Salary for ${trainer.full_name} for ${monthLabel(input.period)} has already been recorded.`,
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
      `INSERT INTO trainer_salary_payments (id, trainer_id, amount_paisa, period, paid_at, method, notes, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(salaryId, input.trainerId, input.amountPaisa, input.period, paidAt, input.method, input.notes ?? null, userId, now);
    const expenseId = insertSystemExpense(db, {
      categoryName: TRAINER_SALARY_CATEGORY,
      description: `Trainer salary — ${trainer.full_name} (${monthLabel(input.period)})`,
      amountPaisa: input.amountPaisa,
      expenseDate: paidDate,
      paymentMethod: input.method,
      referenceNumber: `TRSAL-${input.period}-${trainer.id.slice(0, 6).toUpperCase()}`,
      notes: input.notes ?? null,
      sourceType: 'salary',
      sourceId: salaryId,
      userId
    });
    db.prepare('UPDATE trainer_salary_payments SET expense_id = ? WHERE id = ?').run(expenseId, salaryId);
    writeAudit(db, {
      userId,
      action: 'trainer_salary.pay',
      entityType: 'trainer_salary_payment',
      entityId: salaryId,
      summary: `Paid salary ${formatMoney(input.amountPaisa)} to trainer ${trainer.full_name} for ${monthLabel(input.period)}`
    });
  });
  run();
  return listTrainerSalaryPayments(input.trainerId).find((payment) => payment.id === salaryId)!;
}

export function assignMemberToTrainer(trainerId: string, memberId: string, userId: string): TrainerView {
  const db = getDb();
  const run = db.transaction(() => {
    const trainer = requireRow(
      db.prepare('SELECT id, full_name, status FROM trainers WHERE id = ?').get(trainerId) as
        | { id: string; full_name: string; status: string }
        | undefined,
      'Trainer'
    );
    if (trainer.status !== 'active') {
      throw new AppError('Inactive trainers cannot be assigned new members.', 'TRAINER_INACTIVE');
    }
    const member = requireRow(
      db.prepare('SELECT id, full_name FROM members WHERE id = ?').get(memberId) as
        | { id: string; full_name: string }
        | undefined,
      'Member'
    );
    const existing = db
      .prepare('SELECT id FROM trainer_assignments WHERE trainer_id = ? AND member_id = ? AND unassigned_at IS NULL')
      .get(trainerId, memberId) as { id: string } | undefined;
    if (existing) throw new AppError(`${member.full_name} is already assigned to this trainer.`, 'ALREADY_ASSIGNED');
    const assignmentId = randomUUID();
    db.prepare(
      'INSERT INTO trainer_assignments (id, trainer_id, member_id, assigned_at, unassigned_at) VALUES (?, ?, ?, ?, NULL)'
    ).run(assignmentId, trainerId, memberId, nowIso());
    writeAudit(db, {
      userId,
      action: 'trainer.assign',
      entityType: 'trainer_assignment',
      entityId: assignmentId,
      summary: `Assigned ${member.full_name} to trainer ${trainer.full_name}`
    });
  });
  run();
  return getTrainer(trainerId);
}

export function unassignMemberFromTrainer(assignmentId: string, userId: string): void {
  const db = getDb();
  const run = db.transaction(() => {
    const row = requireRow(
      db
        .prepare(
          `SELECT ta.id, ta.trainer_id, ta.unassigned_at, m.full_name AS member_name, t.full_name AS trainer_name
           FROM trainer_assignments ta
           JOIN members m ON m.id = ta.member_id
           JOIN trainers t ON t.id = ta.trainer_id
           WHERE ta.id = ?`
        )
        .get(assignmentId) as
        | { id: string; trainer_id: string; unassigned_at: string | null; member_name: string; trainer_name: string }
        | undefined,
      'Trainer assignment'
    );
    if (row.unassigned_at) throw new AppError('This assignment has already been removed.', 'ALREADY_UNASSIGNED');
    db.prepare('UPDATE trainer_assignments SET unassigned_at = ? WHERE id = ?').run(nowIso(), assignmentId);
    writeAudit(db, {
      userId,
      action: 'trainer.unassign',
      entityType: 'trainer_assignment',
      entityId: assignmentId,
      summary: `Removed ${row.member_name} from trainer ${row.trainer_name}`
    });
  });
  run();
}

export function listTrainerOptionsForMember(): Array<{ id: string; fullName: string }> {
  return getDb()
    .prepare("SELECT id, full_name AS fullName FROM trainers WHERE status = 'active' ORDER BY full_name COLLATE NOCASE")
    .all() as Array<{ id: string; fullName: string }>;
}
