import { randomUUID } from 'node:crypto';
import { addDays, format, setDate, startOfDay, startOfMonth, subDays, subMonths } from 'date-fns';
import { getDb } from './database/connection';
import { createUser, listRoles } from './services/admin.service';
import { loadSessionUser, setupOwner } from './services/auth.service';
import { createMember } from './services/member.service';
import { createPlan, listPlans } from './services/plan.service';
import { createSubscription, getSubscription, suspendSubscription } from './services/subscription.service';
import { createPayment } from './services/payment.service';
import { createTrainer, assignMemberToTrainer, payTrainerSalary } from './services/trainer.service';
import { createStaff, paySalary } from './services/staff.service';
import { createExpense, listExpenseCategories } from './services/expense.service';
import { addEquipmentMaintenance, createEquipment } from './services/equipment.service';
import { seedStarterPlans } from './database/seed';
import { AppError } from './errors';
import { PAYMENT_METHODS, type Gender, type PaymentMethod } from '../shared/constants';
import { addDaysToDate, monthKey, monthLabel, parseDateOnly, toDateInput, todayISO } from '../shared/dates';
import { calculateTotalPayable } from '../shared/membership';
import type { MemberDetail, MembershipPlan, SessionUser, SubscriptionView } from '../shared/types';

export const DEMO_PASSWORD = 'demo1234';

const taka = (amount: number): number => Math.round(amount * 100);

const MEMBER_NAMES: Array<{ name: string; gender: Gender }> = [
  { name: 'Ayesha Rahman', gender: 'female' },
  { name: 'Imran Hossain', gender: 'male' },
  { name: 'Nusrat Jahan', gender: 'female' },
  { name: 'Sabbir Ahmed', gender: 'male' },
  { name: 'Farhana Islam', gender: 'female' },
  { name: 'Tanvir Alam', gender: 'male' },
  { name: 'Rafiq Hasan', gender: 'male' },
  { name: 'Nabil Chowdhury', gender: 'male' },
  { name: 'Sumaiya Akter', gender: 'female' },
  { name: 'Mehedi Hasan', gender: 'male' },
  { name: 'Rima Sultana', gender: 'female' },
  { name: 'Shahriar Kabir', gender: 'male' },
  { name: 'Sadia Islam', gender: 'female' },
  { name: 'Jannatul Ferdous', gender: 'female' },
  { name: 'Arif Mahmud', gender: 'male' },
  { name: 'Mim Akter', gender: 'female' },
  { name: 'Hasan Mahmud', gender: 'male' },
  { name: 'Rukaiya Binte', gender: 'female' },
  { name: 'Kamal Uddin', gender: 'male' },
  { name: 'Shirin Akter', gender: 'female' },
  { name: 'Mizanur Rahman', gender: 'male' },
  { name: 'Tahmina Akter', gender: 'female' },
  { name: 'Tania Sultana', gender: 'female' },
  { name: 'Sohel Rana', gender: 'male' },
  { name: 'Anika Tabassum', gender: 'female' },
  { name: 'Rasel Ahmed', gender: 'male' },
  { name: 'Fariha Rahman', gender: 'female' },
  { name: 'Sajid Hasan', gender: 'male' },
  { name: 'Nayeem Islam', gender: 'male' },
  { name: 'Mousumi Akter', gender: 'female' },
  { name: 'Parvez Ahmed', gender: 'male' },
  { name: 'Rubina Islam', gender: 'female' },
  { name: 'Shanto Mahmud', gender: 'male' },
  { name: 'Laila Sultana', gender: 'female' },
  { name: 'Jubayer Hossain', gender: 'male' },
  { name: 'Fahmida Rahman', gender: 'female' },
  { name: 'Rezaul Karim', gender: 'male' },
  { name: 'Nasrin Akter', gender: 'female' },
  { name: 'Saif Uddin', gender: 'male' },
  { name: 'Munni Aktar', gender: 'female' },
  { name: 'Arafat Hossain', gender: 'male' },
  { name: 'Tazia Sultana', gender: 'female' },
  { name: 'Bappy Ahmed', gender: 'male' }
];

const CONTACT_FIRST_NAMES = ['Abdul', 'Shahida', 'Kamrul', 'Nasima', 'Jashim', 'Salma', 'Mokbul', 'Rokeya'];
const AREAS = ['Dhanmondi', 'Mirpur', 'Uttara', 'Banani', 'Mohammadpur', 'Bashundhara', 'Gulshan', 'Badda'];
const NOTES = [
  'Prefers morning sessions.',
  'Previous knee injury - avoid heavy squats without supervision.',
  'Interested in personal training.',
  'Evening-only member.',
  'Referred by an existing member.'
];

const ACTIVE_COUNT = 36;
const PLAN_CYCLE = ['Annual', '6 Months', '3 Months', 'Monthly'] as const;
const PLAN_OFFSETS: Record<(typeof PLAN_CYCLE)[number], number[]> = {
  Annual: [15, 45, 75, 105, 135, 165, 195, 225, 255],
  '6 Months': [10, 30, 50, 70, 90, 110, 130, 150, 170],
  '3 Months': [3, 13, 23, 33, 43, 53, 63, 73, 83],
  Monthly: [0, 4, 8, 12, 16, 20, 24, 26, 28]
};
const INITIAL_PAYMENT_RATES = [50, 100, 65, 40, 80];

interface ActiveEntry {
  index: number;
  member: MemberDetail;
  subscription: SubscriptionView;
  plan: MembershipPlan;
  startDate: string;
  totalPayablePaisa: number;
}

export interface DemoAccount {
  username: string;
  fullName: string;
  role: string;
  password: string;
}

export interface DemoSeedSummary {
  ownerUsername: string;
  ownerCreated: boolean;
  accounts: DemoAccount[];
  counts: {
    members: number;
    activeMembers: number;
    subscriptions: number;
    payments: number;
    attendance: number;
    trainers: number;
    trainerSalaryPayments: number;
    staff: number;
    equipment: number;
    expenses: number;
  };
}

function phoneFor(index: number, contact = false): string {
  const prefix = ['017', '018', '019'][index % 3] ?? '017';
  const base = contact ? 30000000 + index * 173 : 10000000 + index * 137;
  return `${prefix}${String(base).slice(-8)}`;
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '.');
}

function localTimestamp(date: string, hour: number, minute = 0): string {
  const value = parseDateOnly(date);
  value.setHours(hour, minute, 0, 0);
  return value.toISOString();
}

function methodAt(index: number): PaymentMethod {
  return PAYMENT_METHODS[index % PAYMENT_METHODS.length] ?? 'cash';
}

function accountPassword(): string {
  return DEMO_PASSWORD;
}

function findWorkingOwner(): SessionUser {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.is_active = 1 AND r.permissions LIKE '%"*"%'
       ORDER BY u.created_at ASC LIMIT 1`
    )
    .get() as { id: string } | undefined;
  const owner = row ? loadSessionUser(row.id) : null;
  if (!owner) {
    throw new AppError(
      'This database has users but no active owner-level account. Sign in as an owner before adding demo data.',
      'DEMO_OWNER_REQUIRED'
    );
  }
  return owner;
}

function ensureExtraPlan(owner: SessionUser, name: string, durationDays: number, priceTaka: number, feeTaka: number): MembershipPlan {
  const existing = listPlans().find((plan) => plan.name.toLowerCase() === name.toLowerCase());
  if (existing) {
    if (!existing.isActive) {
      throw new AppError(`The "${name}" plan exists but is inactive. Activate it before seeding demo data.`, 'DEMO_PLAN_INACTIVE');
    }
    return existing;
  }
  return createPlan(
    {
      name,
      description: name === 'Day Pass' ? 'Single-day access to the gym floor.' : 'Discounted monthly plan for students.',
      durationDays,
      pricePaisa: taka(priceTaka),
      registrationFeePaisa: taka(feeTaka),
      isActive: true
    },
    owner.id
  );
}

function ensureDemoUser(
  owner: SessionUser,
  username: string,
  fullName: string,
  roleName: string,
  roles: ReturnType<typeof listRoles>,
  accounts: DemoAccount[]
): void {
  const db = getDb();
  if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) return;
  const role = roles.find((item) => item.name === roleName);
  if (!role) throw new AppError(`The ${roleName} role is missing.`, 'DEMO_ROLE_MISSING');
  createUser({ username, fullName, roleId: role.id, password: accountPassword() }, owner.id);
  accounts.push({ username, fullName, role: roleName, password: accountPassword() });
}

function memberInput(index: number, joinedAt: string) {
  const person = MEMBER_NAMES[index];
  if (!person) throw new AppError(`Missing demo member at index ${index}.`, 'DEMO_DATA_ERROR');
  const parts = person.name.split(' ');
  const firstName = parts[0] ?? person.name;
  const lastName = parts[parts.length - 1] ?? 'Member';
  const birthYear = 1990 + (index % 15);
  const birthMonth = String((index % 12) + 1).padStart(2, '0');
  const birthDay = String((index % 26) + 1).padStart(2, '0');
  return {
    fullName: person.name,
    phone: phoneFor(index),
    email: `${slug(person.name)}@example.com`,
    gender: person.gender,
    dateOfBirth: `${birthYear}-${birthMonth}-${birthDay}`,
    address: `House ${5 + index}, Road ${1 + (index % 10)}, ${AREAS[index % AREAS.length] ?? 'Dhanmondi'}, Dhaka`,
    emergencyContactName: `${CONTACT_FIRST_NAMES[index % CONTACT_FIRST_NAMES.length] ?? 'Family'} ${lastName}`,
    emergencyContactPhone: phoneFor(index, true),
    notes: index % 4 === 0 ? (NOTES[index % NOTES.length] ?? null) : null,
    joinedAt
  };
}

function monthDate(now: Date, monthsAgo: number, day: number): string {
  let target = setDate(startOfMonth(subMonths(now, monthsAgo)), Math.min(day, 28));
  if (target.getTime() > now.getTime()) target = now;
  return toDateInput(target);
}

function addMonthsSalaryPeriod(now: Date, monthsAgo: number): string {
  return format(subMonths(now, monthsAgo), 'yyyy-MM');
}

function seedInTransaction(now: Date): DemoSeedSummary {
  const db = getDb();
  const today = todayISO(now);

  const count = (table: string): number =>
    (db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count;

  if (count('members') > 0 || count('member_subscriptions') > 0 || count('payments') > 0 || count('attendance') > 0) {
    throw new AppError(
      'Demo data was not added because this database already contains members, memberships, payments or attendance. Use a fresh data folder, or run the reset command if you want to replace it.',
      'DEMO_NOT_EMPTY'
    );
  }
  if (count('trainers') > 0 || count('staff') > 0 || count('expenses') > 0 || count('equipment') > 0) {
    throw new AppError('Demo data was not added because other business records already exist in this database.', 'DEMO_NOT_EMPTY');
  }

  let ownerCreated = false;
  let owner: SessionUser;
  if (count('users') === 0) {
    owner = setupOwner({
      gymName: 'Iron House Fitness',
      fullName: 'Demo Owner',
      username: 'owner',
      password: accountPassword(),
      seedStarterPlans: true
    });
    ownerCreated = true;
  } else {
    owner = findWorkingOwner();
    seedStarterPlans(db);
  }

  const accounts: DemoAccount[] = [];
  if (ownerCreated) {
    accounts.push({ username: owner.username, fullName: owner.fullName, role: owner.roleName, password: accountPassword() });
  }
  const roles = listRoles();
  ensureDemoUser(owner, 'manager', 'Nadia Karim', 'Manager', roles, accounts);
  ensureDemoUser(owner, 'reception', 'Rumana Haque', 'Receptionist', roles, accounts);
  ensureDemoUser(owner, 'accounts', 'Tariq Rahman', 'Accountant', roles, accounts);

  ensureExtraPlan(owner, 'Student Monthly', 30, 1200, 100);
  ensureExtraPlan(owner, 'Day Pass', 1, 500, 0);
  const plans = listPlans();
  const planByName = new Map(plans.map((plan) => [plan.name.toLowerCase(), plan]));
  const requiredPlanNames = ['Monthly', '3 Months', '6 Months', 'Annual'];
  for (const name of requiredPlanNames) {
    const plan = planByName.get(name.toLowerCase());
    if (!plan || !plan.isActive) {
      throw new AppError(`The "${name}" plan is missing or inactive. Activate it before seeding demo data.`, 'DEMO_PLAN_INACTIVE');
    }
  }
  const planFor = (name: string): MembershipPlan => {
    const plan = planByName.get(name.toLowerCase());
    if (!plan) throw new AppError(`The "${name}" plan is missing.`, 'DEMO_PLAN_MISSING');
    return plan;
  };

  const activeEntries: ActiveEntry[] = [];
  for (let index = 0; index < ACTIVE_COUNT; index += 1) {
    const planName = PLAN_CYCLE[index % PLAN_CYCLE.length] ?? 'Monthly';
    const groupIndex = Math.floor(index / PLAN_CYCLE.length);
    const offset = PLAN_OFFSETS[planName][groupIndex] ?? 0;
    const startDate = toDateInput(subDays(now, offset));
    const member = createMember(memberInput(index, startDate), owner.id);
    const plan = planFor(planName);
    const discountPaisa = index % 7 === 0 ? 20_000 : index % 5 === 0 ? 10_000 : 0;
    const totalPayablePaisa = calculateTotalPayable({
      planPricePaisa: plan.pricePaisa,
      registrationFeePaisa: plan.registrationFeePaisa,
      discountPaisa
    });
    const rate = INITIAL_PAYMENT_RATES[index % INITIAL_PAYMENT_RATES.length] ?? 100;
    const initialAmount = Math.min(totalPayablePaisa, Math.max(1, Math.round((totalPayablePaisa * rate) / 100)));
    const saleTimestamp = startDate === today ? now.toISOString() : localTimestamp(startDate, 10, 30);
    const subscription = createSubscription(
      {
        memberId: member.id,
        planId: plan.id,
        startDate,
        discountPaisa,
        initialPayment: {
          amountPaisa: initialAmount,
          method: methodAt(index),
          referenceNumber: index % 3 === 0 ? `DEMO-SALE-${String(index + 1).padStart(3, '0')}` : null,
          paidAt: saleTimestamp
        },
        idempotencyKey: `demo:active:${index}`
      },
      owner.id
    );
    db.prepare('UPDATE member_subscriptions SET created_at = ?, updated_at = ? WHERE id = ?').run(
      saleTimestamp,
      saleTimestamp,
      subscription.id
    );
    activeEntries.push({ index, member, subscription, plan, startDate, totalPayablePaisa });
  }

  // Show one upcoming renewal alongside an active membership.
  const upcomingBase = activeEntries.find(
    (entry) => entry.plan.name === 'Monthly' && entry.startDate === today
  );
  if (upcomingBase) {
    const renewalPlan = planFor('3 Months');
    const renewalStart = addDaysToDate(upcomingBase.subscription.endDate, 1);
    const renewalTotal = calculateTotalPayable({
      planPricePaisa: renewalPlan.pricePaisa,
      registrationFeePaisa: renewalPlan.registrationFeePaisa,
      discountPaisa: 0
    });
    createSubscription(
      {
        memberId: upcomingBase.member.id,
        planId: renewalPlan.id,
        startDate: renewalStart,
        initialPayment: {
          amountPaisa: renewalTotal,
          method: 'card',
          referenceNumber: 'DEMO-UPCOMING-001',
          paidAt: now.toISOString()
        },
        idempotencyKey: 'demo:upcoming:renewal'
      },
      owner.id
    );
  }

  // Add some mid-period payments and some payments received today.
  for (const entry of activeEntries) {
    let current = getSubscription(entry.subscription.id);
    if (entry.index % 5 === 0 && current.duePaisa > 0) {
      const interimDate = addDaysToDate(entry.startDate, 10);
      if (interimDate <= today) {
        const amount = Math.min(current.duePaisa, Math.max(1, Math.round((entry.totalPayablePaisa * 15) / 100)));
        createPayment(
          {
            memberId: entry.member.id,
            amountPaisa: amount,
            method: methodAt(entry.index + 1),
            referenceNumber: `DEMO-PART-${entry.index + 1}`,
            paidAt: localTimestamp(interimDate, 11, 15),
            notes: 'Part payment toward membership balance.',
            allocations: [{ subscriptionId: entry.subscription.id, amountPaisa: amount }],
            idempotencyKey: `demo:active:${entry.index}:mid`
          },
          owner.id
        );
        current = getSubscription(entry.subscription.id);
      }
    }
    const paysToday = entry.index % 4 === 0 || entry.index % 7 === 0;
    if (paysToday && current.duePaisa > 0) {
      const amount = entry.index % 4 === 0
        ? Math.max(1, Math.round(current.duePaisa / 2))
        : current.duePaisa;
      createPayment(
        {
          memberId: entry.member.id,
          amountPaisa: amount,
          method: methodAt(entry.index + 2),
          referenceNumber: `DEMO-TODAY-${entry.index + 1}`,
          paidAt: new Date(now.getTime() - (entry.index + 1) * 60_000).toISOString(),
          notes: null,
          allocations: [{ subscriptionId: entry.subscription.id, amountPaisa: amount }],
          idempotencyKey: `demo:active:${entry.index}:today`
        },
        owner.id
      );
    }
  }

  // Two suspended memberships.
  for (let offset = 0; offset < 2; offset += 1) {
    const index = ACTIVE_COUNT + offset;
    const startDate = toDateInput(subDays(now, offset === 0 ? 35 : 20));
    const member = createMember(memberInput(index, startDate), owner.id);
    const plan = planFor('3 Months');
    const totalPayablePaisa = calculateTotalPayable({
      planPricePaisa: plan.pricePaisa,
      registrationFeePaisa: plan.registrationFeePaisa,
      discountPaisa: 0
    });
    const rate = offset === 0 ? 50 : 70;
    const subscription = createSubscription(
      {
        memberId: member.id,
        planId: plan.id,
        startDate,
        initialPayment: {
          amountPaisa: Math.round((totalPayablePaisa * rate) / 100),
          method: methodAt(index),
          paidAt: localTimestamp(startDate, 10, 0)
        },
        idempotencyKey: `demo:suspended:${offset}`
      },
      owner.id
    );
    db.prepare('UPDATE member_subscriptions SET created_at = ?, updated_at = ? WHERE id = ?').run(
      localTimestamp(startDate, 10, 0),
      localTimestamp(startDate, 10, 0),
      subscription.id
    );
    suspendSubscription(
      { subscriptionId: subscription.id, reason: offset === 0 ? 'Travelling abroad for work.' : 'Medical leave.' },
      owner.id
    );
  }

  // Three expired memberships, including one with an outstanding balance.
  const expiredSeed = [
    { index: ACTIVE_COUNT + 2, planName: 'Monthly', startOffset: 51, rate: 100 },
    { index: ACTIVE_COUNT + 3, planName: '3 Months', startOffset: 140, rate: 60 },
    { index: ACTIVE_COUNT + 4, planName: 'Monthly', startOffset: 40, rate: 70 }
  ];
  for (const seeding of expiredSeed) {
    const startDate = toDateInput(subDays(now, seeding.startOffset));
    const member = createMember(memberInput(seeding.index, startDate), owner.id);
    const plan = planFor(seeding.planName);
    const totalPayablePaisa = calculateTotalPayable({
      planPricePaisa: plan.pricePaisa,
      registrationFeePaisa: plan.registrationFeePaisa,
      discountPaisa: 0
    });
    const subscription = createSubscription(
      {
        memberId: member.id,
        planId: plan.id,
        startDate,
        initialPayment: {
          amountPaisa: Math.round((totalPayablePaisa * seeding.rate) / 100),
          method: methodAt(seeding.index),
          paidAt: localTimestamp(startDate, 10, 0)
        },
        idempotencyKey: `demo:expired:${seeding.index}`
      },
      owner.id
    );
    db.prepare('UPDATE member_subscriptions SET created_at = ?, updated_at = ? WHERE id = ?').run(
      localTimestamp(startDate, 10, 0),
      localTimestamp(startDate, 10, 0),
      subscription.id
    );
  }

  // Members who have not started a plan yet.
  createMember(memberInput(ACTIVE_COUNT + 5, toDateInput(subDays(now, 3))), owner.id);
  createMember(memberInput(ACTIVE_COUNT + 6, today), owner.id);

  // Attendance for today and the preceding three weeks.
  const insertAttendance = db.prepare(
    `INSERT INTO attendance (id, member_id, attendance_date, check_in_at, check_out_at, notes, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (let dayOffset = 0; dayOffset <= 20; dayOffset += 1) {
    const date = subDays(now, dayOffset);
    const dateText = toDateInput(date);
    for (const entry of activeEntries) {
      const shouldAttend =
        dayOffset === 0 ? entry.index % 3 === 0 : (entry.index + dayOffset) % 4 === 0;
      if (!shouldAttend) continue;
      let checkIn: Date;
      let checkOut: string | null;
      if (dayOffset === 0) {
        const dayStart = startOfDay(now);
        const candidate = new Date(now.getTime() - (entry.index * 6 + 5) * 60_000);
        checkIn = candidate.getTime() < dayStart.getTime() ? new Date(dayStart.getTime() + 5 * 60_000) : candidate;
        if (checkIn.getTime() > now.getTime()) checkIn = new Date(Math.max(dayStart.getTime(), now.getTime() - 60_000));
        const staysInside = entry.index === 0 || entry.index === 9 || entry.index === 18;
        if (staysInside) {
          checkOut = null;
        } else {
          const finish = new Date(
            Math.min(now.getTime() - 60_000, checkIn.getTime() + (45 + (entry.index % 30)) * 60_000)
          );
          checkOut = finish.getTime() > checkIn.getTime() ? finish.toISOString() : null;
        }
      } else {
        const start = startOfDay(date);
        const minutes = 6 * 60 + 30 + ((entry.index * 17 + dayOffset * 11) % 600);
        checkIn = new Date(start.getTime() + minutes * 60_000);
        checkOut = new Date(checkIn.getTime() + (60 + (entry.index % 4) * 10) * 60_000).toISOString();
      }
      insertAttendance.run(
        randomUUID(),
        entry.member.id,
        dateText,
        checkIn.toISOString(),
        checkOut,
        dayOffset === 0 && entry.index === 0 ? 'Morning session.' : null,
        owner.id,
        checkIn.toISOString()
      );
    }
  }

  // Trainers, schedules and a few member assignments.
  const rahim = createTrainer(
    {
      fullName: 'Rahim Uddin',
      phone: '01755500101',
      email: 'rahim.uddin@example.com',
      specialization: 'Strength and conditioning',
      salaryPaisa: taka(28000),
      hireDate: toDateInput(subDays(now, 420)),
      status: 'active',
      notes: 'Certified strength coach.',
      schedules: [
        { dayOfWeek: 1, startTime: '06:00', endTime: '10:00' },
        { dayOfWeek: 3, startTime: '06:00', endTime: '10:00' },
        { dayOfWeek: 5, startTime: '16:00', endTime: '20:00' }
      ]
    },
    owner.id
  );
  const sadia = createTrainer(
    {
      fullName: 'Sadia Karim',
      phone: '01755500102',
      email: 'sadia.karim@example.com',
      specialization: 'Yoga and mobility',
      salaryPaisa: taka(22000),
      hireDate: toDateInput(subDays(now, 300)),
      status: 'active',
      notes: 'Group yoga and mobility classes.',
      schedules: [
        { dayOfWeek: 2, startTime: '07:00', endTime: '09:00' },
        { dayOfWeek: 4, startTime: '07:00', endTime: '09:00' },
        { dayOfWeek: 6, startTime: '08:00', endTime: '10:00' }
      ]
    },
    owner.id
  );
  const tanvir = createTrainer(
    {
      fullName: 'Tanvir Ahmed',
      phone: '01755500103',
      email: 'tanvir.ahmed@example.com',
      specialization: 'HIIT and cardio',
      salaryPaisa: taka(18000),
      hireDate: toDateInput(subDays(now, 180)),
      status: 'active',
      notes: 'Evening HIIT classes.',
      schedules: [
        { dayOfWeek: 0, startTime: '18:00', endTime: '20:00' },
        { dayOfWeek: 2, startTime: '18:00', endTime: '20:00' },
        { dayOfWeek: 4, startTime: '18:00', endTime: '20:00' }
      ]
    },
    owner.id
  );
  for (const entry of activeEntries.slice(0, 3)) assignMemberToTrainer(rahim.id, entry.member.id, owner.id);
  for (const entry of activeEntries.slice(3, 5)) assignMemberToTrainer(sadia.id, entry.member.id, owner.id);
  for (const entry of activeEntries.slice(5, 7)) assignMemberToTrainer(tanvir.id, entry.member.id, owner.id);

  // Trainer salary payments for the previous two months.
  const trainerSalarySeeds = [
    { trainer: rahim, method: 'bank' as const },
    { trainer: sadia, method: 'cash' as const },
    { trainer: tanvir, method: 'bank' as const }
  ];
  for (const entry of trainerSalarySeeds) {
    for (const monthsAgo of [2, 1]) {
      const period = addMonthsSalaryPeriod(now, monthsAgo);
      const salaryDate = localTimestamp(
        toDateInput(setDate(startOfMonth(subMonths(now, monthsAgo)), 28)),
        10,
        0
      );
      payTrainerSalary(
        {
          trainerId: entry.trainer.id,
          amountPaisa: entry.trainer.salaryPaisa,
          period,
          paidAt: salaryDate,
          method: entry.method,
          notes: 'Monthly salary.'
        },
        owner.id
      );
    }
  }

  // Staff and salary payments for the previous two months.
  const staffSeeds = [
    { fullName: 'Nadia Karim', position: 'Manager', phone: '01755500201', email: 'nadia.karim@example.com', salary: 25000, hireDays: 500 },
    { fullName: 'Rumana Haque', position: 'Receptionist', phone: '01755500202', email: 'rumana.haque@example.com', salary: 15000, hireDays: 320 },
    { fullName: 'Salma Begum', position: 'Cleaner', phone: '01755500203', email: null, salary: 9000, hireDays: 600 }
  ];
  for (const [index, entry] of staffSeeds.entries()) {
    const staff = createStaff(
      {
        fullName: entry.fullName,
        position: entry.position,
        phone: entry.phone,
        email: entry.email,
        salaryPaisa: taka(entry.salary),
        hireDate: toDateInput(subDays(now, entry.hireDays)),
        status: 'active',
        notes: null
      },
      owner.id
    );
    for (const monthsAgo of [2, 1]) {
      const period = addMonthsSalaryPeriod(now, monthsAgo);
      const salaryDate = localTimestamp(
        toDateInput(setDate(startOfMonth(subMonths(now, monthsAgo)), 28)),
        10,
        0
      );
      paySalary(
        {
          staffId: staff.id,
          amountPaisa: staff.salaryPaisa,
          period,
          paidAt: salaryDate,
          method: index === 1 ? 'cash' : 'bank',
          notes: 'Monthly salary.'
        },
        owner.id
      );
    }
  }

  // Manual operating expenses across three months.
  const categories = new Map(listExpenseCategories().map((category) => [category.name, category]));
  const categoryId = (name: string): string => {
    const category = categories.get(name);
    if (!category) throw new AppError(`Expense category "${name}" is missing.`, 'DEMO_CATEGORY_MISSING');
    return category.id;
  };
  const expenseSeeds = [
    { category: 'Rent', description: 'Gym rent', amount: 10000, monthsAgo: 0, day: 2, method: 'bank' as const },
    { category: 'Rent', description: 'Gym rent', amount: 10000, monthsAgo: 1, day: 2, method: 'bank' as const },
    { category: 'Rent', description: 'Gym rent', amount: 10000, monthsAgo: 2, day: 2, method: 'bank' as const },
    { category: 'Utilities', description: 'Electricity and water', amount: 3500, monthsAgo: 0, day: 10, method: 'bank' as const },
    { category: 'Utilities', description: 'Electricity and water', amount: 3200, monthsAgo: 1, day: 10, method: 'bank' as const },
    { category: 'Utilities', description: 'Electricity and water', amount: 3000, monthsAgo: 2, day: 10, method: 'bank' as const },
    { category: 'Cleaning', description: 'Cleaning supplies and service', amount: 1500, monthsAgo: 0, day: 14, method: 'cash' as const },
    { category: 'Cleaning', description: 'Cleaning supplies and service', amount: 1500, monthsAgo: 1, day: 14, method: 'cash' as const },
    { category: 'Supplies', description: 'Tissue, sanitizer and floor cleaner', amount: 2500, monthsAgo: 0, day: 5, method: 'cash' as const },
    { category: 'Marketing', description: 'Social media promotion', amount: 3000, monthsAgo: 1, day: 15, method: 'mobile' as const },
    { category: 'Other', description: 'Wi-Fi and miscellaneous expenses', amount: 1200, monthsAgo: 2, day: 20, method: 'cash' as const }
  ];
  for (const entry of expenseSeeds) {
    const date = monthDate(now, entry.monthsAgo, entry.day);
    createExpense(
      {
        categoryId: categoryId(entry.category),
        description: `${entry.description} - ${monthLabel(monthKeyFromDate(date))}`,
        amountPaisa: taka(entry.amount),
        expenseDate: date,
        paymentMethod: entry.method,
        notes: null
      },
      owner.id
    );
  }

  // Equipment and maintenance records.
  const treadmill = createEquipment(
    {
      name: 'Treadmill 01',
      category: 'Cardio',
      brand: 'Life Fitness',
      serialNumber: 'LF-TR-001',
      purchaseDate: toDateInput(subDays(now, 240)),
      purchaseCostPaisa: taka(85000),
      condition: 'good',
      location: 'Cardio zone',
      maintenanceIntervalDays: 90,
      notes: null
    },
    owner.id
  );
  addEquipmentMaintenance(
    {
      equipmentId: treadmill.id,
      maintenanceDate: toDateInput(subDays(now, 20)),
      description: 'Belt lubrication and calibration.',
      costPaisa: taka(2500),
      performedBy: 'Technician Rana'
    },
    owner.id
  );

  const treadmillTwo = createEquipment(
    {
      name: 'Treadmill 02',
      category: 'Cardio',
      brand: 'Horizon',
      serialNumber: 'HZ-TR-002',
      purchaseDate: toDateInput(subDays(now, 300)),
      purchaseCostPaisa: taka(72000),
      condition: 'fair',
      location: 'Cardio zone',
      maintenanceIntervalDays: 45,
      notes: null
    },
    owner.id
  );
  addEquipmentMaintenance(
    {
      equipmentId: treadmillTwo.id,
      maintenanceDate: toDateInput(subDays(now, 50)),
      description: 'Motor belt inspection and roller cleaning.',
      costPaisa: taka(1800),
      performedBy: 'Technician Rana'
    },
    owner.id
  );

  const cable = createEquipment(
    {
      name: 'Cable Crossover',
      category: 'Strength',
      brand: 'Technogym',
      serialNumber: 'TG-CC-003',
      purchaseDate: toDateInput(subDays(now, 180)),
      purchaseCostPaisa: taka(150000),
      condition: 'good',
      location: 'Strength area',
      maintenanceIntervalDays: 120,
      notes: null
    },
    owner.id
  );
  addEquipmentMaintenance(
    {
      equipmentId: cable.id,
      maintenanceDate: toDateInput(subDays(now, 35)),
      description: 'Cable tension check.',
      costPaisa: taka(1200),
      performedBy: 'Technician Rana'
    },
    owner.id
  );

  const bench = createEquipment(
    {
      name: 'Training Bench Set',
      category: 'Strength',
      brand: 'Local',
      serialNumber: null,
      purchaseDate: toDateInput(subDays(now, 400)),
      purchaseCostPaisa: taka(25000),
      condition: 'good',
      location: 'Free weights area',
      maintenanceIntervalDays: 180,
      notes: null
    },
    owner.id
  );
  addEquipmentMaintenance(
    {
      equipmentId: bench.id,
      maintenanceDate: toDateInput(subDays(now, 90)),
      description: 'Frame tightening and pad inspection.',
      costPaisa: taka(800),
      performedBy: 'Maintenance team'
    },
    owner.id
  );

  createEquipment(
    {
      name: 'Rowing Machine',
      category: 'Cardio',
      brand: 'Concept2',
      serialNumber: 'C2-RM-005',
      purchaseDate: toDateInput(subDays(now, 30)),
      purchaseCostPaisa: taka(95000),
      condition: 'new',
      location: 'Cardio zone',
      maintenanceIntervalDays: 90,
      notes: null
    },
    owner.id
  );
  createEquipment(
    {
      name: 'Dumbbell Rack',
      category: 'Free Weights',
      brand: 'Local',
      serialNumber: null,
      purchaseDate: toDateInput(subDays(now, 400)),
      purchaseCostPaisa: taka(18000),
      condition: 'needs_repair',
      location: 'Free weights area',
      maintenanceIntervalDays: null,
      notes: 'One shelf bracket is loose.'
    },
    owner.id
  );

  const activeMembers = (
    db
      .prepare(
        `SELECT COUNT(DISTINCT member_id) AS count FROM member_subscriptions
         WHERE cancelled_at IS NULL AND is_suspended = 0 AND start_date <= ? AND end_date >= ?`
      )
      .get(today, today) as { count: number }
  ).count;

  return {
    ownerUsername: owner.username,
    ownerCreated,
    accounts,
    counts: {
      members: count('members'),
      activeMembers,
      subscriptions: count('member_subscriptions'),
      payments: count('payments'),
      attendance: count('attendance'),
      trainers: count('trainers'),
      trainerSalaryPayments: count('trainer_salary_payments'),
      staff: count('staff'),
      equipment: count('equipment'),
      expenses: count('expenses')
    }
  };
}

function monthKeyFromDate(date: string): string {
  return date.slice(0, 7);
}

export function seedDemoData(): DemoSeedSummary {
  const now = new Date();
  const db = getDb();
  const run = db.transaction(() => seedInTransaction(now));
  return run();
}
