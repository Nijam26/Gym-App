import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDatabase, openDatabase } from '../src/main/database/connection';
import { createBackup, restoreBackup } from '../src/main/services/backup.service';
import { createOwner, createTestPlan } from './helpers';
import { createMember, listMembers } from '../src/main/services/member.service';
import { createSubscription, listSubscriptions } from '../src/main/services/subscription.service';
import { listPayments } from '../src/main/services/payment.service';

let directory = '';

afterEach(() => {
  closeDatabase();
  if (directory) rmSync(directory, { recursive: true, force: true });
});

describe('database backup and restore', () => {
  it('creates a backup, then restores it and discards later changes', async () => {
    directory = mkdtempSync(join(tmpdir(), 'gymflow-backup-'));
    const path = join(directory, 'gymflow.db');
    openDatabase(path);
    const owner = createOwner();
    const plan = createTestPlan();
    const member = createMember({ fullName: 'Backup Member', phone: '01800000001' }, owner.id);
    createSubscription(
      {
        memberId: member.id,
        planId: plan.id,
        startDate: '2026-12-22',
        initialPayment: { amountPaisa: 60_000, method: 'cash' },
        idempotencyKey: 'backup-key-001'
      },
      owner.id
    );
    const backupPath = join(directory, 'backup.db');
    const backup = await createBackup(backupPath);
    expect(backup.sizeBytes).toBeGreaterThan(0);
    expect(existsSync(backupPath)).toBe(true);
    await expect(createBackup(backupPath)).rejects.toThrow(/already exists/i);

    createMember({ fullName: 'After Backup Member', phone: '01800000002' }, owner.id);
    expect(listMembers()).toHaveLength(2);
    const restored = await restoreBackup(backupPath);
    expect(restored.restoredFrom).toBe(backupPath);
    expect(existsSync(restored.safetyBackupPath)).toBe(true);
    expect(listMembers().map((item) => item.fullName)).toEqual(['Backup Member']);
    expect(listSubscriptions({ memberId: member.id })).toHaveLength(1);
    expect(listPayments()).toHaveLength(1);
  });
});
