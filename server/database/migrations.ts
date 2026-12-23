import type Database from 'better-sqlite3';

interface Migration {
  version: number;
  name: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_gymflow_schema',
    sql: `
      CREATE TABLE roles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        description TEXT,
        permissions TEXT NOT NULL,
        is_system INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL COLLATE NOCASE UNIQUE,
        password_hash TEXT NOT NULL,
        full_name TEXT NOT NULL,
        role_id TEXT NOT NULL REFERENCES roles(id),
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_login_at TEXT
      );
      CREATE INDEX idx_users_role_id ON users(role_id);

      CREATE TABLE members (
        id TEXT PRIMARY KEY,
        member_code TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT,
        gender TEXT CHECK (gender IS NULL OR gender IN ('male', 'female', 'other')),
        date_of_birth TEXT,
        address TEXT,
        emergency_contact_name TEXT,
        emergency_contact_phone TEXT,
        notes TEXT,
        joined_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_members_name ON members(full_name COLLATE NOCASE);
      CREATE INDEX idx_members_phone ON members(phone);
      CREATE INDEX idx_members_joined_at ON members(joined_at);

      CREATE TABLE membership_plans (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        description TEXT,
        duration_days INTEGER NOT NULL CHECK (duration_days > 0),
        price_paisa INTEGER NOT NULL CHECK (price_paisa >= 0),
        registration_fee_paisa INTEGER NOT NULL DEFAULT 0 CHECK (registration_fee_paisa >= 0),
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE member_subscriptions (
        id TEXT PRIMARY KEY,
        member_id TEXT NOT NULL REFERENCES members(id),
        plan_id TEXT NOT NULL REFERENCES membership_plans(id),
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        duration_days INTEGER NOT NULL CHECK (duration_days > 0),
        plan_price_paisa INTEGER NOT NULL CHECK (plan_price_paisa >= 0),
        registration_fee_paisa INTEGER NOT NULL DEFAULT 0 CHECK (registration_fee_paisa >= 0),
        discount_paisa INTEGER NOT NULL DEFAULT 0 CHECK (discount_paisa >= 0),
        total_payable_paisa INTEGER NOT NULL CHECK (total_payable_paisa >= 0),
        is_suspended INTEGER NOT NULL DEFAULT 0 CHECK (is_suspended IN (0, 1)),
        suspended_at TEXT,
        suspension_reason TEXT,
        cancelled_at TEXT,
        notes TEXT,
        idempotency_key TEXT UNIQUE,
        created_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (end_date >= start_date)
      );
      CREATE INDEX idx_subscriptions_member_id ON member_subscriptions(member_id);
      CREATE INDEX idx_subscriptions_plan_id ON member_subscriptions(plan_id);
      CREATE INDEX idx_subscriptions_end_date ON member_subscriptions(end_date);
      CREATE INDEX idx_subscriptions_created_at ON member_subscriptions(created_at);

      CREATE TABLE payments (
        id TEXT PRIMARY KEY,
        receipt_number TEXT NOT NULL UNIQUE,
        member_id TEXT NOT NULL REFERENCES members(id),
        amount_paisa INTEGER NOT NULL CHECK (amount_paisa > 0),
        method TEXT NOT NULL CHECK (method IN ('cash', 'card', 'bank', 'mobile')),
        reference_number TEXT,
        paid_at TEXT NOT NULL,
        notes TEXT,
        status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed')),
        idempotency_key TEXT UNIQUE,
        created_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_payments_member_id ON payments(member_id);
      CREATE INDEX idx_payments_paid_at ON payments(paid_at);
      CREATE INDEX idx_payments_method ON payments(method);

      CREATE TABLE payment_allocations (
        id TEXT PRIMARY KEY,
        payment_id TEXT NOT NULL REFERENCES payments(id),
        subscription_id TEXT NOT NULL REFERENCES member_subscriptions(id),
        amount_paisa INTEGER NOT NULL CHECK (amount_paisa > 0),
        created_at TEXT NOT NULL,
        UNIQUE (payment_id, subscription_id)
      );
      CREATE INDEX idx_allocations_payment_id ON payment_allocations(payment_id);
      CREATE INDEX idx_allocations_subscription_id ON payment_allocations(subscription_id);

      CREATE TABLE attendance (
        id TEXT PRIMARY KEY,
        member_id TEXT NOT NULL REFERENCES members(id),
        attendance_date TEXT NOT NULL,
        check_in_at TEXT NOT NULL,
        check_out_at TEXT,
        notes TEXT,
        created_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL,
        UNIQUE (member_id, attendance_date),
        CHECK (check_out_at IS NULL OR check_out_at >= check_in_at)
      );
      CREATE INDEX idx_attendance_date ON attendance(attendance_date);
      CREATE INDEX idx_attendance_member_id ON attendance(member_id);
      CREATE INDEX idx_attendance_check_in ON attendance(check_in_at);

      CREATE TABLE trainers (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT,
        specialization TEXT NOT NULL,
        hire_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE trainer_schedules (
        id TEXT PRIMARY KEY,
        trainer_id TEXT NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
        day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        UNIQUE (trainer_id, day_of_week),
        CHECK (end_time > start_time)
      );

      CREATE TABLE trainer_assignments (
        id TEXT PRIMARY KEY,
        trainer_id TEXT NOT NULL REFERENCES trainers(id),
        member_id TEXT NOT NULL REFERENCES members(id),
        assigned_at TEXT NOT NULL,
        unassigned_at TEXT
      );
      CREATE UNIQUE INDEX idx_active_trainer_assignment
        ON trainer_assignments(trainer_id, member_id) WHERE unassigned_at IS NULL;
      CREATE INDEX idx_assignments_member ON trainer_assignments(member_id);

      CREATE TABLE staff (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        position TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT,
        salary_paisa INTEGER NOT NULL DEFAULT 0 CHECK (salary_paisa >= 0),
        hire_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE expense_categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE expenses (
        id TEXT PRIMARY KEY,
        category_id TEXT NOT NULL REFERENCES expense_categories(id),
        description TEXT NOT NULL,
        amount_paisa INTEGER NOT NULL CHECK (amount_paisa > 0),
        expense_date TEXT NOT NULL,
        payment_method TEXT CHECK (payment_method IS NULL OR payment_method IN ('cash', 'card', 'bank', 'mobile')),
        reference_number TEXT,
        notes TEXT,
        source_type TEXT NOT NULL DEFAULT 'manual' CHECK (source_type IN ('manual', 'salary', 'maintenance')),
        source_id TEXT,
        created_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_expenses_date ON expenses(expense_date);
      CREATE INDEX idx_expenses_category ON expenses(category_id);

      CREATE TABLE salary_payments (
        id TEXT PRIMARY KEY,
        staff_id TEXT NOT NULL REFERENCES staff(id),
        amount_paisa INTEGER NOT NULL CHECK (amount_paisa > 0),
        period TEXT NOT NULL,
        paid_at TEXT NOT NULL,
        method TEXT NOT NULL CHECK (method IN ('cash', 'card', 'bank', 'mobile')),
        notes TEXT,
        expense_id TEXT REFERENCES expenses(id),
        created_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL,
        UNIQUE (staff_id, period)
      );
      CREATE INDEX idx_salary_payments_staff ON salary_payments(staff_id);
      CREATE INDEX idx_salary_payments_paid_at ON salary_payments(paid_at);

      CREATE TABLE equipment (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        brand TEXT,
        serial_number TEXT,
        purchase_date TEXT,
        purchase_cost_paisa INTEGER NOT NULL DEFAULT 0 CHECK (purchase_cost_paisa >= 0),
        condition TEXT NOT NULL CHECK (condition IN ('new', 'good', 'fair', 'needs_repair', 'out_of_service')),
        location TEXT,
        maintenance_interval_days INTEGER CHECK (maintenance_interval_days IS NULL OR maintenance_interval_days > 0),
        last_maintenance_date TEXT,
        next_maintenance_date TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_equipment_next_maintenance ON equipment(next_maintenance_date);

      CREATE TABLE equipment_maintenance (
        id TEXT PRIMARY KEY,
        equipment_id TEXT NOT NULL REFERENCES equipment(id),
        maintenance_date TEXT NOT NULL,
        description TEXT NOT NULL,
        cost_paisa INTEGER NOT NULL DEFAULT 0 CHECK (cost_paisa >= 0),
        performed_by TEXT,
        next_due_date TEXT,
        expense_id TEXT REFERENCES expenses(id),
        created_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_equipment_maintenance_equipment ON equipment_maintenance(equipment_id);
      CREATE INDEX idx_equipment_maintenance_date ON equipment_maintenance(maintenance_date);

      CREATE TABLE audit_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT REFERENCES users(id),
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        summary TEXT NOT NULL,
        details TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_audit_created_at ON audit_logs(created_at);
      CREATE INDEX idx_audit_user_id ON audit_logs(user_id);
      CREATE INDEX idx_audit_entity ON audit_logs(entity_type, entity_id);

      CREATE TABLE app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE counters (
        name TEXT PRIMARY KEY,
        value INTEGER NOT NULL DEFAULT 0
      );
    `
  },
  {
    version: 2,
    name: 'member_profile_photos',
    sql: `
      ALTER TABLE members ADD COLUMN photo_data BLOB;
      ALTER TABLE members ADD COLUMN photo_mime TEXT;
    `
  },
  {
    version: 3,
    name: 'trainer_salaries',
    sql: `
      ALTER TABLE trainers ADD COLUMN salary_paisa INTEGER NOT NULL DEFAULT 0 CHECK (salary_paisa >= 0);

      CREATE TABLE trainer_salary_payments (
        id TEXT PRIMARY KEY,
        trainer_id TEXT NOT NULL REFERENCES trainers(id),
        amount_paisa INTEGER NOT NULL CHECK (amount_paisa > 0),
        period TEXT NOT NULL,
        paid_at TEXT NOT NULL,
        method TEXT NOT NULL CHECK (method IN ('cash', 'card', 'bank', 'mobile')),
        notes TEXT,
        expense_id TEXT REFERENCES expenses(id),
        created_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL,
        UNIQUE (trainer_id, period)
      );
      CREATE INDEX idx_trainer_salary_payments_trainer ON trainer_salary_payments(trainer_id);
      CREATE INDEX idx_trainer_salary_payments_paid_at ON trainer_salary_payments(paid_at);
    `
  }
];

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set(
    (db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>).map((row) => row.version)
  );

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    const apply = db.transaction(() => {
      db.exec(migration.sql);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        migration.version,
        migration.name,
        new Date().toISOString()
      );
    });
    apply();
  }
}

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;
