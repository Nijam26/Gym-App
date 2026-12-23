import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import http from 'node:http';
import { dirname, join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import express from 'express';
import { createApiRouter } from './api';
import { closeDatabase, openDatabase } from './database/connection';
import { DEMO_PASSWORD, seedDemoData } from './demo';

const root = resolve(process.cwd());
const shouldOpenBrowser = process.argv.includes('--open');
const seedMode = process.argv.includes('--seed-demo');
const forceReset = process.argv.includes('--force');
const port = Number(process.env.PORT ?? 5173);
const dataDirectory = process.env.GYMFLOW_DATA_DIR
  ? resolve(process.env.GYMFLOW_DATA_DIR)
  : join(root, 'data');
const databasePath = process.env.GYMFLOW_DB_PATH
  ? resolve(process.env.GYMFLOW_DB_PATH)
  : join(dataDirectory, 'gymflow.db');

async function importLegacyElectronData(): Promise<void> {
  if (process.env.GYMFLOW_DB_PATH || process.platform !== 'win32' || existsSync(databasePath)) return;
  const appData = process.env.APPDATA;
  if (!appData) return;
  const legacyPath = join(appData, 'GYMFlow', 'gymflow.db');
  if (!existsSync(legacyPath)) return;
  try {
    mkdirSync(dirname(databasePath), { recursive: true });
    const source = new Database(legacyPath, { readonly: true, fileMustExist: true });
    await source.backup(databasePath);
    source.close();
    console.log(`Imported existing desktop data from ${legacyPath}`);
  } catch (error) {
    console.warn('Could not import the old desktop database; starting a fresh database instead.', error);
  }
}

function openBrowser(url: string): void {
  if (!shouldOpenBrowser || process.env.GYMFLOW_NO_OPEN === '1') return;
  try {
    const command =
      process.platform === 'win32'
        ? { file: 'cmd.exe', args: ['/c', 'start', '', url] }
        : process.platform === 'darwin'
          ? { file: 'open', args: [url] }
          : { file: 'xdg-open', args: [url] };
    const child = spawn(command.file, command.args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => undefined);
    child.unref();
  } catch {
    // The URL is printed in the terminal, so opening the browser is best-effort.
  }
}

async function start(): Promise<void> {
  if (seedMode) {
    runDemoSeed();
    return;
  }
  await importLegacyElectronData();
  openDatabase(databasePath);

  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use('/api', createApiRouter());

  const httpServer = http.createServer(app);

  const distDirectory = join(root, 'dist');
  if (!existsSync(join(distDirectory, 'index.html'))) {
    console.error('No production build found. Run "npm run build" first.');
    process.exit(1);
  }
  app.use(express.static(distDirectory, { index: false }));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      res.sendFile(join(distDirectory, 'index.html'));
      return;
    }
    next();
  });

  httpServer.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${port} is already in use. Close the other process or set a different PORT.`);
    } else {
      console.error('GYMFlow server failed to start:', error);
    }
    process.exit(1);
  });

  httpServer.listen(port, '127.0.0.1', () => {
    const url = `http://localhost:${port}/`;
    console.log('');
    console.log('GYMFlow is running');
    console.log(`  Local: ${url}`);
    console.log(`  Database: ${databasePath}`);
    console.log('  Press Ctrl+C to stop the server.');
    console.log('');
    if (shouldOpenBrowser) openBrowser(url);
  });

  const shutdown = (): void => {
    httpServer.close(() => {
      try {
        closeDatabase();
      } catch {
        // The database may already be closed.
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

function runDemoSeed(): void {
  try {
    if (forceReset) {
      rmSync(databasePath, { force: true });
      rmSync(`${databasePath}-wal`, { force: true });
      rmSync(`${databasePath}-shm`, { force: true });
    }
    openDatabase(databasePath);
    const summary = seedDemoData();
    closeDatabase();
    console.log('');
    console.log('Demo data created');
    console.log(`  Members: ${summary.counts.members}`);
    console.log(`  Active memberships: ${summary.counts.activeMembers}`);
    console.log(`  Subscriptions: ${summary.counts.subscriptions}`);
    console.log(`  Payments: ${summary.counts.payments}`);
    console.log(`  Attendance records: ${summary.counts.attendance}`);
    console.log(`  Trainers: ${summary.counts.trainers}`);
    console.log(`  Trainer salary payments: ${summary.counts.trainerSalaryPayments}`);
    console.log(`  Staff: ${summary.counts.staff}`);
    console.log(`  Equipment: ${summary.counts.equipment}`);
    console.log(`  Expenses: ${summary.counts.expenses}`);
    console.log('  Login accounts:');
    if (!summary.ownerCreated) {
      console.log(`    ${summary.ownerUsername} (Owner) - existing account, password unchanged`);
    }
    for (const account of summary.accounts) {
      console.log(`    ${account.username} / ${account.password} (${account.role}) - ${account.fullName}`);
    }
    if (summary.ownerCreated && !summary.accounts.some((account) => account.username === summary.ownerUsername)) {
      console.log(`    ${summary.ownerUsername} / ${DEMO_PASSWORD} (Owner)`);
    }
    console.log('');
    process.exit(0);
  } catch (error) {
    try {
      closeDatabase();
    } catch {
      // The database may not have been opened yet.
    }
    console.error('');
    console.error('Could not create demo data:');
    console.error(error instanceof Error ? error.message : String(error));
    console.error('');
    process.exit(1);
  }
}

void start().catch((error) => {
  console.error('Fatal server error:', error);
  process.exit(1);
});
