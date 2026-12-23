import { copyFileSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import Database from 'better-sqlite3';
import { format } from 'date-fns';
import { backupTo, closeDatabase, getDb, getDbPath, openDatabase } from '../database/connection';
import { writeAudit } from '../database/helpers';
import { AppError } from '../errors';
import { LATEST_SCHEMA_VERSION } from '../database/migrations';
import type { BackupResult, DatabaseInfo, RestoreResult } from '../../shared/types';

export function getDatabaseInfo(): DatabaseInfo {
  const path = getDbPath();
  const backupDirectory = join(dirname(path), 'backups');
  return {
    path,
    sizeBytes: existsSync(path) ? statSync(path).size : 0,
    backupDirectory
  };
}

export function defaultBackupDirectory(): string {
  const directory = join(dirname(getDbPath()), 'backups');
  mkdirSync(directory, { recursive: true });
  return directory;
}

export function defaultBackupName(prefix = 'GymFlow-Backup'): string {
  return `${prefix}-${format(new Date(), 'yyyyMMdd-HHmmss')}.db`;
}

export async function createBackup(destination: string): Promise<BackupResult> {
  if (existsSync(destination)) {
    throw new AppError('A file already exists at that backup location. Choose another name.', 'BACKUP_EXISTS');
  }
  mkdirSync(dirname(destination), { recursive: true });
  await backupTo(destination);
  return { path: destination, sizeBytes: statSync(destination).size };
}

function validateBackupFile(filePath: string): void {
  if (!existsSync(filePath)) throw new AppError('The selected backup file does not exist.', 'BACKUP_NOT_FOUND');
  let probe: Database.Database | null = null;
  try {
    probe = new Database(filePath, { readonly: true, fileMustExist: true });
    const integrity = probe.pragma('integrity_check', { simple: true });
    if (integrity !== 'ok') throw new AppError('The selected file failed its database integrity check.', 'BACKUP_INVALID');
    const tables = probe
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((row) => (row as { name: string }).name);
    for (const required of ['users', 'roles', 'members', 'schema_migrations']) {
      if (!tables.includes(required)) {
        throw new AppError('The selected file is not a GYMFlow database backup.', 'BACKUP_INVALID');
      }
    }
    const version = probe.prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations').get() as {
      version: number;
    };
    if (version.version > LATEST_SCHEMA_VERSION) {
      throw new AppError('This backup was created by a newer version of GYMFlow and cannot be restored here.', 'BACKUP_TOO_NEW');
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('The selected file could not be read as a GYMFlow database backup.', 'BACKUP_INVALID');
  } finally {
    probe?.close();
  }
}

export async function restoreBackup(sourcePath: string): Promise<RestoreResult> {
  const dbPath = getDbPath();
  validateBackupFile(sourcePath);
  if (sourcePath === dbPath) {
    throw new AppError('Choose a backup file, not the live database file.', 'RESTORE_SAME_FILE');
  }
  const directory = defaultBackupDirectory();
  const safetyBackupPath = join(directory, defaultBackupName('GymFlow-BeforeRestore'));
  await backupTo(safetyBackupPath);
  closeDatabase();
  try {
    rmSync(`${dbPath}-wal`, { force: true });
    rmSync(`${dbPath}-shm`, { force: true });
    copyFileSync(sourcePath, dbPath);
    openDatabase(dbPath);
    writeAudit(getDb(), {
      action: 'database.restore',
      entityType: 'database',
      summary: `Restored database from ${basename(sourcePath)}`
    });
    return { restoredFrom: sourcePath, safetyBackupPath };
  } catch (error) {
    closeDatabase();
    try {
      copyFileSync(safetyBackupPath, dbPath);
      rmSync(`${dbPath}-wal`, { force: true });
      rmSync(`${dbPath}-shm`, { force: true });
      openDatabase(dbPath);
    } catch (rollbackError) {
      console.error('[gymflow] restore rollback failed:', rollbackError);
    }
    if (error instanceof AppError) throw error;
    throw new AppError('The database could not be restored. The previous database was kept.', 'RESTORE_FAILED');
  }
}
