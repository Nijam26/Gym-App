import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDatabase, openDatabase } from '../src/main/database/connection';
import { createOwner, createTestPlan } from './helpers';
import { createMember, listMembers } from '../src/main/services/member.service';
import { createSubscription, listSubscriptions } from '../src/main/services/subscription.service';

let directory = '';

afterEach(() => {
  closeDatabase();
  if (directory) rmSync(directory, { recursive: true, force: true });
});

describe('database persistence', () => {
  it('keeps members, subscriptions and payments after closing and reopening the file', () => {
    directory = mkdtempSync(join(tmpdir(), 'gymflow-test-'));
    const path = join(directory, 'gymflow.db');
    openDatabase(path);
    const owner = createOwner();
    const plan = createTestPlan();
    const member = createMember({ fullName: 'Persistent Member', phone: '01888888888' }, owner.id);
    const subscription = createSubscription(
      {
        memberId: member.id,
        planId: plan.id,
        startDate: '2026-12-21',
        initialPayment: { amountPaisa: 60_000, method: 'cash' },
        idempotencyKey: 'persist-key-001'
      },
      owner.id
    );
    closeDatabase();
    openDatabase(path);
    const members = listMembers();
    expect(members).toHaveLength(1);
    expect(members[0]?.fullName).toBe('Persistent Member');
    const subscriptions = listSubscriptions({ memberId: member.id });
    expect(subscriptions).toHaveLength(1);
    expect(subscriptions[0]?.paidPaisa).toBe(60_000);
    expect(subscriptions[0]?.id).toBe(subscription.id);
  });
});
