import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { getDb } from '../database/connection';
import { nowIso, requireRow, sqlLikeTerm, writeAudit } from '../database/helpers';
import { AppError } from '../errors';
import type { PaymentMethod } from '../../shared/constants';
import { formatMoney } from '../../shared/money';
import type {
  ExpenseCategory,
  ExpenseInput,
  ExpenseListFilters,
  ExpenseView
} from '../../shared/types';

export const STAFF_SALARY_CATEGORY = 'Staff Salaries';
export const TRAINER_SALARY_CATEGORY = 'Trainer Salaries';
export const EQUIPMENT_MAINTENANCE_CATEGORY = 'Equipment Maintenance';

interface CategoryRow {
  id: string;
  name: string;
  is_active: number;
  created_at: string;
  expense_count: number;
  total_spent_paisa: number;
}

function mapCategory(row: CategoryRow): ExpenseCategory {
  return {
    id: row.id,
    name: row.name,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    expenseCount: row.expense_count,
    totalSpentPaisa: row.total_spent_paisa
  };
}

export function listExpenseCategories(): ExpenseCategory[] {
  const rows = getDb()
    .prepare(
      `SELECT c.id, c.name, c.is_active, c.created_at,
              COUNT(e.id) AS expense_count,
              COALESCE(SUM(e.amount_paisa), 0) AS total_spent_paisa
       FROM expense_categories c
       LEFT JOIN expenses e ON e.category_id = c.id
       GROUP BY c.id
       ORDER BY c.is_active DESC, c.name COLLATE NOCASE ASC`
    )
    .all() as CategoryRow[];
  return rows.map(mapCategory);
}

export function createExpenseCategory(name: string, userId: string): ExpenseCategory {
  const db = getDb();
  const id = randomUUID();
  const run = db.transaction(() => {
    const duplicate = db.prepare('SELECT id FROM expense_categories WHERE name = ? COLLATE NOCASE').get(name) as
      | { id: string }
      | undefined;
    if (duplicate) throw new AppError(`An expense category named "${name}" already exists.`, 'DUPLICATE_CATEGORY');
    const now = nowIso();
    db.prepare('INSERT INTO expense_categories (id, name, is_active, created_at, updated_at) VALUES (?, ?, 1, ?, ?)').run(
      id,
      name,
      now,
      now
    );
    writeAudit(db, {
      userId,
      action: 'expense_category.create',
      entityType: 'expense_category',
      entityId: id,
      summary: `Created expense category ${name}`
    });
  });
  run();
  return listExpenseCategories().find((category) => category.id === id)!;
}

export function updateExpenseCategory(
  categoryId: string,
  input: { name?: string; isActive?: boolean },
  userId: string
): ExpenseCategory {
  const db = getDb();
  const run = db.transaction(() => {
    const current = requireRow(
      db.prepare('SELECT id, name, is_active FROM expense_categories WHERE id = ?').get(categoryId) as
        | { id: string; name: string; is_active: number }
        | undefined,
      'Expense category'
    );
    const name = input.name ?? current.name;
    const duplicate = db
      .prepare('SELECT id FROM expense_categories WHERE name = ? COLLATE NOCASE AND id <> ?')
      .get(name, categoryId) as { id: string } | undefined;
    if (duplicate) throw new AppError(`An expense category named "${name}" already exists.`, 'DUPLICATE_CATEGORY');
    const isActive = input.isActive === undefined ? current.is_active === 1 : input.isActive;
    db.prepare('UPDATE expense_categories SET name = ?, is_active = ?, updated_at = ? WHERE id = ?').run(
      name,
      isActive ? 1 : 0,
      nowIso(),
      categoryId
    );
    writeAudit(db, {
      userId,
      action: 'expense_category.update',
      entityType: 'expense_category',
      entityId: categoryId,
      summary: `Updated expense category ${name}${isActive ? '' : ' (inactive)'}`
    });
  });
  run();
  return listExpenseCategories().find((category) => category.id === categoryId)!;
}

interface ExpenseRow {
  id: string;
  category_id: string;
  category_name: string;
  description: string;
  amount_paisa: number;
  expense_date: string;
  payment_method: PaymentMethod | null;
  reference_number: string | null;
  notes: string | null;
  source_type: 'manual' | 'salary' | 'maintenance';
  source_id: string | null;
  created_at: string;
  created_by_name: string | null;
}

function mapExpense(row: ExpenseRow): ExpenseView {
  return {
    id: row.id,
    categoryId: row.category_id,
    categoryName: row.category_name,
    description: row.description,
    amountPaisa: row.amount_paisa,
    expenseDate: row.expense_date,
    paymentMethod: row.payment_method,
    referenceNumber: row.reference_number,
    notes: row.notes,
    sourceType: row.source_type,
    sourceId: row.source_id,
    createdAt: row.created_at,
    createdByName: row.created_by_name ?? 'System'
  };
}

const EXPENSE_SELECT = `
  SELECT e.id, e.category_id, c.name AS category_name, e.description, e.amount_paisa,
         e.expense_date, e.payment_method, e.reference_number, e.notes, e.source_type,
         e.source_id, e.created_at, u.full_name AS created_by_name
  FROM expenses e
  JOIN expense_categories c ON c.id = e.category_id
  LEFT JOIN users u ON u.id = e.created_by
`;

export function listExpenses(filters: ExpenseListFilters = {}): ExpenseView[] {
  const db = getDb();
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (filters.categoryId && filters.categoryId !== 'all') {
    conditions.push('e.category_id = ?');
    params.push(filters.categoryId);
  }
  if (filters.from) {
    conditions.push('e.expense_date >= ?');
    params.push(filters.from);
  }
  if (filters.to) {
    conditions.push('e.expense_date <= ?');
    params.push(filters.to);
  }
  if (filters.q) {
    const term = sqlLikeTerm(filters.q);
    conditions.push(
      "(e.description LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR COALESCE(e.reference_number, '') LIKE ? ESCAPE '\\')"
    );
    params.push(term, term, term);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`${EXPENSE_SELECT} ${where} ORDER BY e.expense_date DESC, e.created_at DESC`)
    .all(...params) as ExpenseRow[];
  return rows.map(mapExpense);
}

export function getExpense(expenseId: string): ExpenseView {
  const row = getDb().prepare(`${EXPENSE_SELECT} WHERE e.id = ?`).get(expenseId) as ExpenseRow | undefined;
  return requireRow(row, 'Expense') && mapExpense(row as ExpenseRow);
}

export interface SystemExpenseInput {
  categoryName: string;
  description: string;
  amountPaisa: number;
  expenseDate: string;
  paymentMethod?: PaymentMethod | null;
  referenceNumber?: string | null;
  notes?: string | null;
  sourceType: 'salary' | 'maintenance';
  sourceId: string;
  userId: string | null;
}

/** Used by payroll and maintenance so their costs appear in P&L reports. */
export function insertSystemExpense(db: Database.Database, input: SystemExpenseInput): string {
  let category = db
    .prepare('SELECT id FROM expense_categories WHERE name = ? COLLATE NOCASE')
    .get(input.categoryName) as { id: string } | undefined;
  if (!category) {
    const now = nowIso();
    category = { id: randomUUID() };
    db.prepare('INSERT INTO expense_categories (id, name, is_active, created_at, updated_at) VALUES (?, ?, 1, ?, ?)').run(
      category.id,
      input.categoryName,
      now,
      now
    );
  }
  const expenseId = randomUUID();
  const now = nowIso();
  db.prepare(
    `INSERT INTO expenses (
      id, category_id, description, amount_paisa, expense_date, payment_method,
      reference_number, notes, source_type, source_id, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    expenseId,
    category.id,
    input.description,
    input.amountPaisa,
    input.expenseDate,
    input.paymentMethod ?? null,
    input.referenceNumber ?? null,
    input.notes ?? null,
    input.sourceType,
    input.sourceId,
    input.userId,
    now,
    now
  );
  return expenseId;
}

export function createExpense(input: ExpenseInput, userId: string): ExpenseView {
  const db = getDb();
  let expenseId = '';
  const run = db.transaction(() => {
    const category = requireRow(
      db.prepare('SELECT id, name, is_active FROM expense_categories WHERE id = ?').get(input.categoryId) as
        | { id: string; name: string; is_active: number }
        | undefined,
      'Expense category'
    );
    if (category.is_active !== 1) {
      throw new AppError('This expense category is inactive. Choose an active category or enable it first.', 'CATEGORY_INACTIVE');
    }
    expenseId = randomUUID();
    const now = nowIso();
    db.prepare(
      `INSERT INTO expenses (
        id, category_id, description, amount_paisa, expense_date, payment_method,
        reference_number, notes, source_type, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?, ?)`
    ).run(
      expenseId,
      input.categoryId,
      input.description,
      input.amountPaisa,
      input.expenseDate,
      input.paymentMethod ?? null,
      input.referenceNumber ?? null,
      input.notes ?? null,
      userId,
      now,
      now
    );
    writeAudit(db, {
      userId,
      action: 'expense.create',
      entityType: 'expense',
      entityId: expenseId,
      summary: `Recorded expense ${formatMoney(input.amountPaisa)} (${category.name})`,
      details: { category: category.name }
    });
  });
  run();
  return getExpense(expenseId);
}

export function updateExpense(expenseId: string, input: Partial<ExpenseInput>, userId: string): ExpenseView {
  const db = getDb();
  const run = db.transaction(() => {
    const current = requireRow(db.prepare('SELECT * FROM expenses WHERE id = ?').get(expenseId) as
      | {
          id: string;
          category_id: string;
          description: string;
          amount_paisa: number;
          expense_date: string;
          payment_method: PaymentMethod | null;
          reference_number: string | null;
          notes: string | null;
          source_type: 'manual' | 'salary' | 'maintenance';
        }
      | undefined, 'Expense');
    if (current.source_type !== 'manual') {
      throw new AppError(
        'This expense was generated from a salary or maintenance record. Change it from that record instead.',
        'LINKED_EXPENSE'
      );
    }
    const categoryId = input.categoryId ?? current.category_id;
    if (categoryId !== current.category_id) {
      const category = db.prepare('SELECT is_active FROM expense_categories WHERE id = ?').get(categoryId) as
        | { is_active: number }
        | undefined;
      if (!category) throw new AppError('Expense category not found.', 'NOT_FOUND');
      if (category.is_active !== 1) throw new AppError('This expense category is inactive.', 'CATEGORY_INACTIVE');
    }
    const next = {
      categoryId,
      description: input.description ?? current.description,
      amountPaisa: input.amountPaisa ?? current.amount_paisa,
      expenseDate: input.expenseDate ?? current.expense_date,
      paymentMethod: input.paymentMethod === undefined ? current.payment_method : input.paymentMethod,
      referenceNumber: input.referenceNumber === undefined ? current.reference_number : input.referenceNumber,
      notes: input.notes === undefined ? current.notes : input.notes
    };
    db.prepare(
      `UPDATE expenses SET category_id = ?, description = ?, amount_paisa = ?, expense_date = ?,
        payment_method = ?, reference_number = ?, notes = ?, updated_at = ? WHERE id = ?`
    ).run(
      next.categoryId,
      next.description,
      next.amountPaisa,
      next.expenseDate,
      next.paymentMethod ?? null,
      next.referenceNumber ?? null,
      next.notes ?? null,
      nowIso(),
      expenseId
    );
    writeAudit(db, {
      userId,
      action: 'expense.update',
      entityType: 'expense',
      entityId: expenseId,
      summary: `Updated expense ${next.description}`
    });
  });
  run();
  return getExpense(expenseId);
}

export function deleteExpense(expenseId: string, userId: string): void {
  const db = getDb();
  const run = db.transaction(() => {
    const current = requireRow(
      db.prepare('SELECT id, description, source_type, amount_paisa FROM expenses WHERE id = ?').get(expenseId) as
        | { id: string; description: string; source_type: string; amount_paisa: number }
        | undefined,
      'Expense'
    );
    if (current.source_type !== 'manual') {
      throw new AppError(
        'This expense was generated from a salary or maintenance record and cannot be deleted here.',
        'LINKED_EXPENSE'
      );
    }
    db.prepare('DELETE FROM expenses WHERE id = ?').run(expenseId);
    writeAudit(db, {
      userId,
      action: 'expense.delete',
      entityType: 'expense',
      entityId: expenseId,
      summary: `Deleted expense ${current.description} (${formatMoney(current.amount_paisa)})`
    });
  });
  run();
}
