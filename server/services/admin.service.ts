import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getDb } from '../database/connection';
import { getSettings, nowIso, parsePermissions, requireRow, sqlLikeTerm, writeAudit } from '../database/helpers';
import { AppError } from '../errors';
import { ALL_PERMISSIONS, normalizePermissions } from '../../shared/permissions';
import type {
  AppSettings,
  AuditListFilters,
  AuditLog,
  RoleInput,
  RoleView,
  UserAccount,
  UserCreateInput,
  UserUpdateInput
} from '../../shared/types';

export function readSettings(): AppSettings {
  return getSettings(getDb());
}

export function updateSettings(input: AppSettings, userId: string): AppSettings {
  const db = getDb();
  const run = db.transaction(() => {
    const now = nowIso();
    const upsert = db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    );
    const entries: Array<[keyof AppSettings, string]> = [
      ['gymName', input.gymName],
      ['gymAddress', input.gymAddress],
      ['gymPhone', input.gymPhone],
      ['gymEmail', input.gymEmail],
      ['receiptPrefix', input.receiptPrefix],
      ['receiptFooter', input.receiptFooter],
      ['reminderDays', String(input.reminderDays)]
    ];
    for (const [key, value] of entries) upsert.run(key, value, now);
    writeAudit(db, {
      userId,
      action: 'settings.update',
      entityType: 'app_settings',
      summary: 'Updated gym and receipt settings'
    });
  });
  run();
  return readSettings();
}

interface RoleRow {
  id: string;
  name: string;
  description: string | null;
  permissions: string;
  is_system: number;
  user_count: number;
}

function mapRole(row: RoleRow): RoleView {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    permissions: parsePermissions(row.permissions),
    isSystem: row.is_system === 1,
    userCount: row.user_count
  };
}

export function listRoles(): RoleView[] {
  const rows = getDb()
    .prepare(
      `SELECT r.id, r.name, r.description, r.permissions, r.is_system,
              (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) AS user_count
       FROM roles r ORDER BY CASE r.name WHEN 'Owner' THEN 0 ELSE 1 END, r.name COLLATE NOCASE`
    )
    .all() as RoleRow[];
  return rows.map(mapRole);
}

function getRoleRow(roleId: string): RoleRow {
  return requireRow(
    getDb()
      .prepare(
        `SELECT r.id, r.name, r.description, r.permissions, r.is_system,
                (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) AS user_count
         FROM roles r WHERE r.id = ?`
      )
      .get(roleId) as RoleRow | undefined,
    'Role'
  );
}

function assertRoleNameFree(name: string, exceptId?: string): void {
  const row = getDb()
    .prepare('SELECT id FROM roles WHERE name = ? COLLATE NOCASE AND id <> ?')
    .get(name, exceptId ?? '') as { id: string } | undefined;
  if (row) throw new AppError(`A role named "${name}" already exists.`, 'DUPLICATE_ROLE');
}

export function createRole(input: RoleInput, userId: string): RoleView {
  const db = getDb();
  const roleId = randomUUID();
  const run = db.transaction(() => {
    assertRoleNameFree(input.name);
    const permissions = normalizePermissions(input.permissions);
    const now = nowIso();
    db.prepare(
      `INSERT INTO roles (id, name, description, permissions, is_system, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`
    ).run(roleId, input.name, input.description ?? null, JSON.stringify(permissions), now, now);
    writeAudit(db, {
      userId,
      action: 'role.create',
      entityType: 'role',
      entityId: roleId,
      summary: `Created role ${input.name}`
    });
  });
  run();
  return listRoles().find((role) => role.id === roleId)!;
}

export function updateRole(roleId: string, input: Partial<RoleInput>, userId: string): RoleView {
  const db = getDb();
  const run = db.transaction(() => {
    const current = getRoleRow(roleId);
    if (current.name.toLowerCase() === 'owner') {
      throw new AppError('The Owner role is protected and cannot be changed.', 'OWNER_ROLE_LOCKED');
    }
    const name = input.name ?? current.name;
    assertRoleNameFree(name, roleId);
    const permissions =
      input.permissions === undefined ? parsePermissions(current.permissions) : normalizePermissions(input.permissions);
    if (permissions.length === 0) {
      throw new AppError('Choose at least one permission for this role.', 'ROLE_NO_PERMISSIONS');
    }
    db.prepare(
      'UPDATE roles SET name = ?, description = ?, permissions = ?, updated_at = ? WHERE id = ?'
    ).run(
      name,
      input.description === undefined ? current.description : input.description,
      JSON.stringify(permissions),
      nowIso(),
      roleId
    );
    writeAudit(db, {
      userId,
      action: 'role.update',
      entityType: 'role',
      entityId: roleId,
      summary: `Updated role ${name}`
    });
  });
  run();
  return listRoles().find((role) => role.id === roleId)!;
}

interface UserRow {
  id: string;
  username: string;
  full_name: string;
  role_id: string;
  role_name: string;
  is_active: number;
  created_at: string;
  last_login_at: string | null;
}

function mapUser(row: UserRow): UserAccount {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    roleId: row.role_id,
    roleName: row.role_name,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at
  };
}

export function listUsers(): UserAccount[] {
  const rows = getDb()
    .prepare(
      `SELECT u.id, u.username, u.full_name, u.role_id, r.name AS role_name, u.is_active, u.created_at, u.last_login_at
       FROM users u JOIN roles r ON r.id = u.role_id
       ORDER BY CASE u.is_active WHEN 1 THEN 0 ELSE 1 END, u.full_name COLLATE NOCASE`
    )
    .all() as UserRow[];
  return rows.map(mapUser);
}

function permissionsOfRole(roleId: string): string[] {
  const row = getDb().prepare('SELECT permissions FROM roles WHERE id = ?').get(roleId) as
    | { permissions: string }
    | undefined;
  if (!row) throw new AppError('The selected role was not found.', 'NOT_FOUND');
  return parsePermissions(row.permissions);
}

function isFullAccess(permissions: readonly string[]): boolean {
  return permissions.includes('*') || ALL_PERMISSIONS.every((permission) => permissions.includes(permission));
}

function countOtherActiveFullAccessUsers(exceptUserId: string): number {
  return (getDb()
    .prepare(
      `SELECT u.id, r.permissions FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.is_active = 1 AND u.id <> ?`
    )
    .all(exceptUserId) as Array<{ id: string; permissions: string }>).filter((row) =>
    isFullAccess(parsePermissions(row.permissions))
  ).length;
}

export function createUser(input: UserCreateInput, actorUserId: string): UserAccount {
  const db = getDb();
  const userId = randomUUID();
  const run = db.transaction(() => {
    const duplicate = db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE').get(input.username) as
      | { id: string }
      | undefined;
    if (duplicate) throw new AppError(`The username "${input.username}" is already taken.`, 'DUPLICATE_USERNAME');
    permissionsOfRole(input.roleId);
    const now = nowIso();
    db.prepare(
      `INSERT INTO users (id, username, password_hash, full_name, role_id, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(userId, input.username, bcrypt.hashSync(input.password, 10), input.fullName, input.roleId, now, now);
    writeAudit(db, {
      userId: actorUserId,
      action: 'user.create',
      entityType: 'user',
      entityId: userId,
      summary: `Created user account ${input.username}`
    });
  });
  run();
  return listUsers().find((user) => user.id === userId)!;
}

export function updateUser(userId: string, input: UserUpdateInput, actorUserId: string): UserAccount {
  const db = getDb();
  const run = db.transaction(() => {
    const current = listUsers().find((user) => user.id === userId);
    if (!current) throw new AppError('User account not found.', 'NOT_FOUND');
    const next = {
      fullName: input.fullName ?? current.fullName,
      roleId: input.roleId ?? current.roleId,
      isActive: input.isActive ?? current.isActive
    };
    if (next.roleId !== current.roleId) permissionsOfRole(next.roleId);
    if (userId === actorUserId && next.isActive === false) {
      throw new AppError('You cannot deactivate your own account.', 'SELF_DEACTIVATION');
    }
    const losesFullAccess =
      current.isActive &&
      isFullAccess(permissionsOfRole(current.roleId)) &&
      (!next.isActive || !isFullAccess(permissionsOfRole(next.roleId)));
    if (losesFullAccess && countOtherActiveFullAccessUsers(userId) === 0) {
      throw new AppError('At least one active owner-level account must remain.', 'LAST_OWNER');
    }
    db.prepare('UPDATE users SET full_name = ?, role_id = ?, is_active = ?, updated_at = ? WHERE id = ?').run(
      next.fullName,
      next.roleId,
      next.isActive ? 1 : 0,
      nowIso(),
      userId
    );
    if (input.password) {
      db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
        bcrypt.hashSync(input.password, 10),
        nowIso(),
        userId
      );
    }
    const changes: string[] = [];
    if (next.fullName !== current.fullName) changes.push('name');
    if (next.roleId !== current.roleId) changes.push('role');
    if (next.isActive !== current.isActive) changes.push(next.isActive ? 'reactivated' : 'deactivated');
    if (input.password) changes.push('password reset');
    writeAudit(db, {
      userId: actorUserId,
      action: 'user.update',
      entityType: 'user',
      entityId: userId,
      summary: `Updated user ${current.username}${changes.length ? ` (${changes.join(', ')})` : ''}`
    });
  });
  run();
  return listUsers().find((user) => user.id === userId)!;
}

export function listAuditLogs(filters: AuditListFilters = {}): AuditLog[] {
  const db = getDb();
  const limit = filters.limit ?? 250;
  const params: unknown[] = [];
  let where = '';
  if (filters.q) {
    const term = sqlLikeTerm(filters.q);
    where = `WHERE al.summary LIKE ? ESCAPE '\\' OR al.action LIKE ? ESCAPE '\\' OR COALESCE(u.full_name, '') LIKE ? ESCAPE '\\'`;
    params.push(term, term, term);
  }
  params.push(limit);
  const rows = db
    .prepare(
      `SELECT al.id, al.user_id, u.full_name AS user_name, al.action, al.entity_type, al.entity_id,
              al.summary, al.details, al.created_at
       FROM audit_logs al LEFT JOIN users u ON u.id = al.user_id
       ${where}
       ORDER BY al.created_at DESC LIMIT ?`
    )
    .all(...params) as Array<{
    id: string;
    user_id: string | null;
    user_name: string | null;
    action: string;
    entity_type: string;
    entity_id: string | null;
    summary: string;
    details: string | null;
    created_at: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    summary: row.summary,
    details: row.details,
    createdAt: row.created_at
  }));
}
