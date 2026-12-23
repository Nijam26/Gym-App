import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getDb } from '../database/connection';
import { getSettings, nowIso, parsePermissions, writeAudit } from '../database/helpers';
import { seedStarterPlans } from '../database/seed';
import { AppError } from '../errors';
import type { LoginInput, SessionUser, SetupInput, SetupStatus } from '../../shared/types';

interface AuthUserRow {
  id: string;
  username: string;
  full_name: string;
  is_active: number;
  role_id: string;
  role_name: string;
  permissions: string;
}

function loadUserRow(userId: string): AuthUserRow | undefined {
  return getDb()
    .prepare(
      `SELECT u.id, u.username, u.full_name, u.is_active, u.role_id, r.name AS role_name, r.permissions
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.id = ?`
    )
    .get(userId) as AuthUserRow | undefined;
}

function toSessionUser(row: AuthUserRow): SessionUser {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    roleId: row.role_id,
    roleName: row.role_name,
    permissions: parsePermissions(row.permissions)
  };
}

export function getSetupStatus(): SetupStatus {
  const db = getDb();
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
  return { needsSetup: count === 0, gymName: count === 0 ? null : getSettings(db).gymName };
}

export function setupOwner(input: SetupInput): SessionUser {
  const db = getDb();
  const run = db.transaction(() => {
    const { count } = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
    if (count > 0) {
      throw new AppError('GYMFlow has already been set up. Sign in instead.', 'SETUP_COMPLETE');
    }
    const ownerRole = db.prepare('SELECT id FROM roles WHERE name = ?').get('Owner') as { id: string } | undefined;
    if (!ownerRole) throw new AppError('The Owner role is missing. Reinstall the application.', 'ROLE_MISSING');

    const now = nowIso();
    const userId = randomUUID();
    db.prepare(
      `INSERT INTO users (id, username, password_hash, full_name, role_id, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(userId, input.username, bcrypt.hashSync(input.password, 10), input.fullName, ownerRole.id, now, now);

    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ('gymName', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(input.gymName, now);

    if (input.seedStarterPlans !== false) {
      const { count: planCount } = db.prepare('SELECT COUNT(*) AS count FROM membership_plans').get() as { count: number };
      if (planCount === 0) seedStarterPlans(db);
    }

    writeAudit(db, {
      userId,
      action: 'setup',
      entityType: 'application',
      summary: 'Completed initial setup and created the owner account'
    });
    return userId;
  });
  const userId = run();
  const row = loadUserRow(userId);
  if (!row) throw new AppError('The owner account could not be loaded.', 'USER_MISSING');
  return toSessionUser(row);
}

export function login(input: LoginInput): SessionUser {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.password_hash, u.full_name, u.is_active, u.role_id, r.name AS role_name, r.permissions
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.username = ?`
    )
    .get(input.username) as (AuthUserRow & { password_hash: string }) | undefined;

  const passwordOk = row ? bcrypt.compareSync(input.password, row.password_hash) : false;
  if (!row || !passwordOk) {
    throw new AppError('Incorrect username or password.', 'AUTH_INVALID');
  }
  if (!row.is_active) {
    throw new AppError('This account has been deactivated. Contact an owner for access.', 'ACCOUNT_INACTIVE');
  }

  const now = nowIso();
  db.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?').run(now, now, row.id);
  writeAudit(db, {
    userId: row.id,
    action: 'login',
    entityType: 'user',
    entityId: row.id,
    summary: `${row.username} signed in`
  });
  return toSessionUser(row);
}

export function loadSessionUser(userId: string | null | undefined): SessionUser | null {
  if (!userId) return null;
  const row = loadUserRow(userId);
  if (!row || !row.is_active) return null;
  return toSessionUser(row);
}

export function logLogout(userId: string): void {
  const db = getDb();
  const row = db.prepare('SELECT username FROM users WHERE id = ?').get(userId) as { username: string } | undefined;
  if (row) {
    writeAudit(db, {
      userId,
      action: 'logout',
      entityType: 'user',
      entityId: userId,
      summary: `${row.username} signed out`
    });
  }
}
