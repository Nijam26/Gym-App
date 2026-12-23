import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { runMigrations } from './migrations';
import { seedDefaults } from './seed';

let database: Database.Database | null = null;
let databasePath = '';

export function openDatabase(path: string): Database.Database {
  if (database) return database;
  mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('busy_timeout = 5000');
  runMigrations(db);
  seedDefaults(db);
  database = db;
  databasePath = path;
  return db;
}

export function getDb(): Database.Database {
  if (!database) {
    throw new Error('The GYMFlow database has not been opened.');
  }
  return database;
}

export function getDbPath(): string {
  if (!databasePath) throw new Error('The GYMFlow database has not been opened.');
  return databasePath;
}

export function closeDatabase(): void {
  if (!database) return;
  database.pragma('wal_checkpoint(TRUNCATE)');
  database.close();
  database = null;
}

export function isDatabaseOpen(): boolean {
  return database !== null;
}

export async function backupTo(destination: string): Promise<void> {
  if (!database) throw new Error('The GYMFlow database has not been opened.');
  await database.backup(destination);
}
