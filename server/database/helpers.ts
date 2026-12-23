import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { AppError } from '../errors';
import { DEFAULT_SETTINGS } from './seed';
import type { AppSettings } from '../../shared/types';

export const nowIso = (): string => new Date().toISOString();

export function incrementCounter(db: Database.Database, name: string): number {
  const row = db
    .prepare(
      `INSERT INTO counters (name, value) VALUES (?, 1)
       ON CONFLICT(name) DO UPDATE SET value = counters.value + 1
       RETURNING value`
    )
    .get(name) as { value: number } | undefined;
  return row?.value ?? 1;
}

export function nextMemberCode(db: Database.Database): string {
  const next = incrementCounter(db, 'member');
  return `M-${String(next).padStart(4, '0')}`;
}

export function getSettingValue(db: Database.Database, key: keyof AppSettings | string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as { value: string } | undefined;
  if (row) return row.value;
  return DEFAULT_SETTINGS[key] ?? fallback;
}

export function getSettings(db: Database.Database): AppSettings {
  const read = (key: keyof AppSettings): string => getSettingValue(db, key, DEFAULT_SETTINGS[key] ?? '');
  const reminderRaw = Number(read('reminderDays'));
  return {
    gymName: read('gymName') || 'GYMFlow',
    gymAddress: read('gymAddress'),
    gymPhone: read('gymPhone'),
    gymEmail: read('gymEmail'),
    receiptPrefix: read('receiptPrefix') || 'GYM',
    receiptFooter: read('receiptFooter'),
    reminderDays: Number.isFinite(reminderRaw) && reminderRaw >= 0 ? Math.floor(reminderRaw) : 7
  };
}

export function nextReceiptNumber(db: Database.Database, localDate: string): string {
  const prefix = getSettingValue(db, 'receiptPrefix', 'GYM') || 'GYM';
  const next = incrementCounter(db, 'receipt');
  const compactDate = localDate.replaceAll('-', '');
  return `${prefix}-${compactDate}-${String(next).padStart(4, '0')}`;
}

export interface AuditInput {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  details?: unknown;
}

export function writeAudit(db: Database.Database, input: AuditInput): void {
  db.prepare(
    `INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, summary, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    randomUUID(),
    input.userId ?? null,
    input.action,
    input.entityType,
    input.entityId ?? null,
    input.summary,
    input.details === undefined ? null : JSON.stringify(input.details),
    nowIso()
  );
}

export function requireRow<T>(row: T | undefined | null, entity: string): T {
  if (!row) throw new AppError(`${entity} was not found.`, 'NOT_FOUND');
  return row as T;
}

export function sqlLikeTerm(q: string): string {
  return `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

export function parsePermissions(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}
