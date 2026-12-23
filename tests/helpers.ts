import { setupOwner } from '../src/main/services/auth.service';
import { createPlan } from '../src/main/services/plan.service';
import { getDb } from '../src/main/database/connection';
import type { MembershipPlan, SessionUser } from '../src/shared/types';

export const OWNER_INPUT = {
  gymName: 'Test Strength Club',
  fullName: 'Test Owner',
  username: 'owner',
  password: 'correct-horse-battery',
  seedStarterPlans: false
};

export function createOwner(): SessionUser {
  return setupOwner(OWNER_INPUT);
}

export function createTestPlan(overrides: Partial<{
  name: string;
  durationDays: number;
  pricePaisa: number;
  registrationFeePaisa: number;
}> = {}): MembershipPlan {
  const actor = getDb().prepare('SELECT id FROM users LIMIT 1').get() as { id: string } | undefined;
  if (!actor) throw new Error('Create an owner account before seeding test plans.');
  return createPlan(
    {
      name: overrides.name ?? 'Monthly',
      description: 'Test plan',
      durationDays: overrides.durationDays ?? 30,
      pricePaisa: overrides.pricePaisa ?? 150_000,
      registrationFeePaisa: overrides.registrationFeePaisa ?? 20_000,
      isActive: true
    },
    actor.id
  );
}
