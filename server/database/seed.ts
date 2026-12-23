import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { DEFAULT_ROLES } from '../../shared/permissions';
import type { RolePermission } from '../../shared/permissions';

const DEFAULT_EXPENSE_CATEGORIES = [
  'Rent',
  'Utilities',
  'Equipment Maintenance',
  'Staff Salaries',
  'Trainer Salaries',
  'Cleaning',
  'Supplies',
  'Marketing',
  'Other'
];

interface StarterPlan {
  name: string;
  description: string;
  durationDays: number;
  pricePaisa: number;
  registrationFeePaisa: number;
}

export const STARTER_PLANS: StarterPlan[] = [
  { name: 'Monthly', description: 'Flexible 30-day membership.', durationDays: 30, pricePaisa: 150_000, registrationFeePaisa: 20_000 },
  { name: '3 Months', description: 'Three months of unlimited access.', durationDays: 90, pricePaisa: 400_000, registrationFeePaisa: 20_000 },
  { name: '6 Months', description: 'Six months of unlimited access.', durationDays: 180, pricePaisa: 750_000, registrationFeePaisa: 20_000 },
  { name: 'Annual', description: 'Best value for committed members.', durationDays: 365, pricePaisa: 1_200_000, registrationFeePaisa: 20_000 }
];

export const DEFAULT_SETTINGS: Record<string, string> = {
  gymName: 'GYMFlow',
  gymAddress: '',
  gymPhone: '',
  gymEmail: '',
  receiptPrefix: 'GYM',
  receiptFooter: 'Thank you for training with us.',
  reminderDays: '7'
};

export function seedDefaults(db: Database.Database): void {
  const now = new Date().toISOString();
  const run = db.transaction(() => {
    const findRole = db.prepare('SELECT id FROM roles WHERE name = ?');
    const insertRole = db.prepare(
      'INSERT INTO roles (id, name, description, permissions, is_system, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)'
    );
    for (const role of DEFAULT_ROLES) {
      if (findRole.get(role.name)) continue;
      insertRole.run(randomUUID(), role.name, role.description, JSON.stringify(role.permissions), now, now);
    }

    const findCategory = db.prepare('SELECT id FROM expense_categories WHERE name = ?');
    const insertCategory = db.prepare(
      'INSERT INTO expense_categories (id, name, is_active, created_at, updated_at) VALUES (?, ?, 1, ?, ?)'
    );
    for (const name of DEFAULT_EXPENSE_CATEGORIES) {
      if (findCategory.get(name)) continue;
      insertCategory.run(randomUUID(), name, now, now);
    }

    const upsertSetting = db.prepare(`
      INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO NOTHING
    `);
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      upsertSetting.run(key, value, now);
    }

    const initCounter = db.prepare('INSERT INTO counters (name, value) VALUES (?, 0) ON CONFLICT(name) DO NOTHING');
    for (const name of ['member', 'receipt']) initCounter.run(name);
  });
  run();
}

export function seedStarterPlans(db: Database.Database): void {
  const now = new Date().toISOString();
  const insert = db.prepare(`
    INSERT INTO membership_plans (id, name, description, duration_days, price_paisa, registration_fee_paisa, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    ON CONFLICT(name) DO NOTHING
  `);
  for (const plan of STARTER_PLANS) {
    insert.run(randomUUID(), plan.name, plan.description, plan.durationDays, plan.pricePaisa, plan.registrationFeePaisa, now, now);
  }
}

export type { RolePermission };
