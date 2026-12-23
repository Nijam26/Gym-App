import { randomUUID } from 'node:crypto';
import { getDb } from '../database/connection';
import { nowIso, requireRow, writeAudit } from '../database/helpers';
import { AppError } from '../errors';
import { todayISO } from '../../shared/dates';
import type { MembershipPlan, MembershipPlanInput } from '../../shared/types';

interface PlanRow {
  id: string;
  name: string;
  description: string | null;
  duration_days: number;
  price_paisa: number;
  registration_fee_paisa: number;
  is_active: number;
  created_at: string;
  updated_at: string;
  active_subscriptions: number;
}

function mapPlan(row: PlanRow): MembershipPlan {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    durationDays: row.duration_days,
    pricePaisa: row.price_paisa,
    registrationFeePaisa: row.registration_fee_paisa,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    activeSubscriptions: row.active_subscriptions
  };
}

const PLAN_SELECT = `
  SELECT p.id, p.name, p.description, p.duration_days, p.price_paisa, p.registration_fee_paisa,
         p.is_active, p.created_at, p.updated_at,
         (SELECT COUNT(*) FROM member_subscriptions s
          WHERE s.plan_id = p.id AND s.cancelled_at IS NULL AND s.is_suspended = 0
            AND s.start_date <= ? AND s.end_date >= ?) AS active_subscriptions
  FROM membership_plans p
`;

export function listPlans(): MembershipPlan[] {
  const today = todayISO();
  const rows = getDb()
    .prepare(`${PLAN_SELECT} ORDER BY p.is_active DESC, p.price_paisa ASC, p.name ASC`)
    .all(today, today) as PlanRow[];
  return rows.map(mapPlan);
}

export function getPlan(planId: string): MembershipPlan {
  const today = todayISO();
  const row = requireRow(
    getDb().prepare(`${PLAN_SELECT} WHERE p.id = ?`).get(today, today, planId) as PlanRow | undefined,
    'Membership plan'
  );
  return mapPlan(row);
}

function assertUniquePlanName(name: string, exceptId?: string): void {
  const row = getDb()
    .prepare('SELECT id FROM membership_plans WHERE name = ? COLLATE NOCASE AND id <> ?')
    .get(name, exceptId ?? '') as { id: string } | undefined;
  if (row) throw new AppError(`A membership plan named "${name}" already exists.`, 'DUPLICATE_PLAN');
}

export function createPlan(input: MembershipPlanInput, userId: string): MembershipPlan {
  const db = getDb();
  const planId = randomUUID();
  const run = db.transaction(() => {
    assertUniquePlanName(input.name);
    const now = nowIso();
    db.prepare(
      `INSERT INTO membership_plans (id, name, description, duration_days, price_paisa, registration_fee_paisa, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      planId,
      input.name,
      input.description ?? null,
      input.durationDays,
      input.pricePaisa,
      input.registrationFeePaisa,
      input.isActive === false ? 0 : 1,
      now,
      now
    );
    writeAudit(db, {
      userId,
      action: 'plan.create',
      entityType: 'membership_plan',
      entityId: planId,
      summary: `Created membership plan ${input.name}`
    });
  });
  run();
  return getPlan(planId);
}

export function updatePlan(planId: string, input: Partial<MembershipPlanInput>, userId: string): MembershipPlan {
  const db = getDb();
  const run = db.transaction(() => {
    const current = requireRow(db.prepare('SELECT * FROM membership_plans WHERE id = ?').get(planId) as
      | {
          name: string;
          description: string | null;
          duration_days: number;
          price_paisa: number;
          registration_fee_paisa: number;
          is_active: number;
        }
      | undefined, 'Membership plan');
    const name = input.name ?? current.name;
    assertUniquePlanName(name, planId);
    const next = {
      name,
      description: input.description === undefined ? current.description : input.description,
      durationDays: input.durationDays ?? current.duration_days,
      pricePaisa: input.pricePaisa ?? current.price_paisa,
      registrationFeePaisa: input.registrationFeePaisa ?? current.registration_fee_paisa,
      isActive: input.isActive === undefined ? current.is_active === 1 : input.isActive
    };
    db.prepare(
      `UPDATE membership_plans SET name = ?, description = ?, duration_days = ?, price_paisa = ?,
        registration_fee_paisa = ?, is_active = ?, updated_at = ? WHERE id = ?`
    ).run(
      next.name,
      next.description,
      next.durationDays,
      next.pricePaisa,
      next.registrationFeePaisa,
      next.isActive ? 1 : 0,
      nowIso(),
      planId
    );
    writeAudit(db, {
      userId,
      action: 'plan.update',
      entityType: 'membership_plan',
      entityId: planId,
      summary: `Updated membership plan ${next.name}`
    });
  });
  run();
  return getPlan(planId);
}
