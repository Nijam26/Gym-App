import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, openDatabase } from '../server/database/connection';
import { createOwner, createTestPlan } from './helpers';
import { createMember, getMemberDetail, removeMemberPhoto, setMemberPhoto } from '../server/services/member.service';
import { createSubscription } from '../server/services/subscription.service';
import { createPayment, listPayments } from '../server/services/payment.service';
import {
  createRole,
  createUser,
  listAuditLogs,
  listRoles,
  listUsers,
  updateRole,
  updateUser
} from '../server/services/admin.service';
import { createExpense, deleteExpense, listExpenseCategories, listExpenses, updateExpense } from '../server/services/expense.service';
import { createStaff, listSalaryPayments, paySalary, updateStaff } from '../server/services/staff.service';
import { addEquipmentMaintenance, createEquipment, listEquipment } from '../server/services/equipment.service';
import {
  createTrainer,
  listTrainerSalaryPayments,
  payTrainerSalary,
  updateTrainer
} from '../server/services/trainer.service';
import { getDashboardData, getReportData } from '../server/services/report.service';
import { getRenewalStartDate } from '../shared/membership';
import { addDaysToDate, todayISO } from '../shared/dates';
import type { SessionUser } from '../shared/types';

let owner: SessionUser;

beforeEach(() => {
  closeDatabase();
  openDatabase(':memory:');
  owner = createOwner();
});

afterEach(() => {
  closeDatabase();
});

describe('users, roles and access protection', () => {
  it('creates roles and users, and enforces unique usernames and protected roles', () => {
    const roles = listRoles();
    const ownerRole = roles.find((role) => role.name === 'Owner')!;
    const receptionRole = roles.find((role) => role.name === 'Receptionist')!;
    expect(ownerRole.permissions).toEqual(['*']);
    expect(receptionRole.permissions).toContain('members.manage');
    expect(receptionRole.permissions).not.toContain('expenses.view');
    expect(() => updateRole(ownerRole.id, { name: 'Super Owner' }, owner.id)).toThrow(/protected/i);

    const custom = createRole(
      { name: 'Front Desk Lead', description: 'Custom role', permissions: ['dashboard.view', 'members.view'] },
      owner.id
    );
    expect(custom.permissions).toEqual(['dashboard.view', 'members.view']);
    const updated = updateRole(custom.id, { permissions: ['dashboard.view', 'members.view', 'attendance.view'] }, owner.id);
    expect(updated.permissions).toContain('attendance.view');
    expect(() => createRole({ name: 'front desk lead', permissions: ['members.view'] }, owner.id)).toThrow(/already exists/i);

    const user = createUser({ username: 'desk.lead', fullName: 'Desk Lead', roleId: custom.id, password: 'StrongPass1' }, owner.id);
    expect(user.roleName).toBe('Front Desk Lead');
    expect(user.isActive).toBe(true);
    expect(() =>
      createUser({ username: 'DESK.LEAD', fullName: 'Duplicate', roleId: custom.id, password: 'StrongPass1' }, owner.id)
    ).toThrow(/already taken/i);
    expect(listUsers()).toHaveLength(2);
  });

  it('protects the last active full-access account and self-deactivation', () => {
    const ownerRole = listRoles().find((role) => role.name === 'Owner')!;
    const secondOwner = createUser(
      { username: 'owner2', fullName: 'Second Owner', roleId: ownerRole.id, password: 'AnotherPass1' },
      owner.id
    );
    expect(() => updateUser(owner.id, { isActive: false }, owner.id)).toThrow(/own account/i);
    updateUser(owner.id, { isActive: false }, secondOwner.id);
    expect(() => updateUser(secondOwner.id, { isActive: false }, owner.id)).toThrow(/at least one active owner-level/i);
    expect(listUsers().find((user) => user.id === secondOwner.id)?.isActive).toBe(true);
  });

  it('changes permissions and deactivates accounts', () => {
    const receptionRole = listRoles().find((role) => role.name === 'Receptionist')!;
    const user = createUser(
      { username: 'reception', fullName: 'Front Desk', roleId: receptionRole.id, password: 'Reception123' },
      owner.id
    );
    updateRole(
      receptionRole.id,
      { permissions: ['dashboard.view', 'members.view', 'payments.view'] },
      owner.id
    );
    expect(listRoles().find((role) => role.id === receptionRole.id)?.permissions).toEqual([
      'dashboard.view',
      'members.view',
      'payments.view'
    ]);
    updateUser(user.id, { isActive: false }, owner.id);
    expect(listUsers().find((item) => item.id === user.id)?.isActive).toBe(false);
  });
});

describe('expenses, payroll and maintenance', () => {
  it('links salary and maintenance records to expenses and protects those expenses', () => {
    const plan = createTestPlan();
    const member = createMember({ fullName: 'Operations Member', phone: '01900000001' }, owner.id);
    const subscription = createSubscription(
      {
        memberId: member.id,
        planId: plan.id,
        startDate: todayISO(),
        initialPayment: { amountPaisa: 50_000, method: 'cash' },
        idempotencyKey: 'ops-key-001'
      },
      owner.id
    );
    const rentCategory = listExpenseCategories().find((category) => category.name === 'Rent')!;
    const rent = createExpense(
      {
        categoryId: rentCategory.id,
        description: 'Shop rent',
        amountPaisa: 1_200_000,
        expenseDate: todayISO()
      },
      owner.id
    );
    expect(rent.sourceType).toBe('manual');

    const staff = createStaff(
      {
        fullName: 'Salma Begum',
        position: 'Cleaner',
        phone: '01900000002',
        salaryPaisa: 1_500_000,
        hireDate: todayISO(),
        status: 'active'
      },
      owner.id
    );
    const period = todayISO().slice(0, 7);
    const salary = paySalary(
      {
        staffId: staff.id,
        amountPaisa: 1_500_000,
        period,
        paidAt: new Date().toISOString(),
        method: 'cash'
      },
      owner.id
    );
    expect(salary.expenseId).not.toBeNull();
    expect(listSalaryPayments(staff.id)).toHaveLength(1);
    expect(() =>
      paySalary(
        { staffId: staff.id, amountPaisa: 1_500_000, period, paidAt: new Date().toISOString(), method: 'cash' },
        owner.id
      )
    ).toThrow(/already been recorded/i);
    updateStaff(staff.id, { salaryPaisa: 1_600_000 }, owner.id);
    expect(listSalaryPayments(staff.id)[0]?.amountPaisa).toBe(1_500_000);

    const equipment = createEquipment(
      {
        name: 'Treadmill 01',
        category: 'Cardio',
        purchaseDate: todayISO(),
        purchaseCostPaisa: 8_000_000,
        condition: 'good',
        maintenanceIntervalDays: 90
      },
      owner.id
    );
    expect(equipment.nextMaintenanceDate).toBe(addDaysToDate(todayISO(), 90));
    const withMaintenance = addEquipmentMaintenance(
      {
        equipmentId: equipment.id,
        maintenanceDate: todayISO(),
        description: 'Belt replacement',
        costPaisa: 250_000,
        performedBy: 'Technician Rana'
      },
      owner.id
    );
    expect(withMaintenance.maintenances).toHaveLength(1);
    expect(withMaintenance.lastMaintenanceDate).toBe(todayISO());
    expect(withMaintenance.nextMaintenanceDate).toBe(addDaysToDate(todayISO(), 90));
    expect(listEquipment()[0]?.maintenances[0]?.costPaisa).toBe(250_000);

    const allExpenses = listExpenses();
    expect(allExpenses).toHaveLength(3);
    expect(allExpenses.filter((expense) => expense.sourceType === 'salary')).toHaveLength(1);
    expect(allExpenses.filter((expense) => expense.sourceType === 'maintenance')).toHaveLength(1);
    const salaryExpense = allExpenses.find((expense) => expense.sourceType === 'salary')!;
    const maintenanceExpense = allExpenses.find((expense) => expense.sourceType === 'maintenance')!;
    expect(() => updateExpense(salaryExpense.id, { description: 'Changed' }, owner.id)).toThrow(/generated from/i);
    expect(() => deleteExpense(maintenanceExpense.id, owner.id)).toThrow(/generated from/i);
    deleteExpense(rent.id, owner.id);
    expect(listExpenses()).toHaveLength(2);

    const report = getReportData({ from: todayISO(), to: todayISO() });
    expect(report.summary.collectedPaisa).toBe(50_000);
    expect(report.summary.billedPaisa).toBe(subscription.totalPayablePaisa);
    expect(report.summary.expensesPaisa).toBe(1_500_000 + 250_000);
    expect(report.summary.netPaisa).toBe(50_000 - 1_750_000);
    expect(report.expensesByCategory.map((item) => item.categoryName)).toEqual(
      expect.arrayContaining(['Staff Salaries', 'Equipment Maintenance'])
    );
    const dashboard = getDashboardData();
    expect(dashboard.kpis.todayCollectionPaisa).toBe(50_000);
    expect(dashboard.kpis.outstandingDuesPaisa).toBe(subscription.duePaisa);
  });

  it('pays trainer salaries and links them to Trainer Salaries expenses', () => {
    const trainer = createTrainer(
      {
        fullName: 'Trainer Rahim',
        phone: '01900000004',
        email: null,
        specialization: 'Strength training',
        salaryPaisa: 2_800_000,
        hireDate: todayISO(),
        status: 'active',
        notes: null,
        schedules: []
      },
      owner.id
    );
    expect(trainer.salaryPaisa).toBe(2_800_000);

    const period = todayISO().slice(0, 7);
    const salary = payTrainerSalary(
      {
        trainerId: trainer.id,
        amountPaisa: 2_800_000,
        period,
        paidAt: new Date().toISOString(),
        method: 'bank'
      },
      owner.id
    );
    expect(salary.trainerName).toBe('Trainer Rahim');
    expect(salary.expenseId).not.toBeNull();
    expect(listTrainerSalaryPayments(trainer.id)).toHaveLength(1);
    expect(() =>
      payTrainerSalary(
        {
          trainerId: trainer.id,
          amountPaisa: 2_800_000,
          period,
          paidAt: new Date().toISOString(),
          method: 'bank'
        },
        owner.id
      )
    ).toThrow(/already been recorded/i);
    expect(updateTrainer(trainer.id, { salaryPaisa: 3_000_000 }, owner.id).salaryPaisa).toBe(3_000_000);
    expect(listTrainerSalaryPayments(trainer.id)[0]?.amountPaisa).toBe(2_800_000);

    const expense = listExpenses().find((item) => item.id === salary.expenseId)!;
    expect(expense.categoryName).toBe('Trainer Salaries');
    expect(expense.sourceType).toBe('salary');
    expect(() => updateExpense(expense.id, { description: 'Changed' }, owner.id)).toThrow(/generated from/i);
    expect(listExpenseCategories().some((category) => category.name === 'Trainer Salaries')).toBe(true);
  });
});

describe('member photos', () => {
  it('stores a resized-image payload in the database and returns a data URL', () => {
    const member = createMember({ fullName: 'Photo Member', phone: '01900000003' }, owner.id);
    expect(getMemberDetail(member.id).photoDataUrl).toBeNull();
    const updated = setMemberPhoto(member.id, Buffer.from([1, 2, 3]), 'image/png', owner.id);
    expect(updated.photoDataUrl).toBe('data:image/png;base64,AQID');
    const cleared = removeMemberPhoto(member.id, owner.id);
    expect(cleared.photoDataUrl).toBeNull();
    expect(listAuditLogs({ q: 'photo' }).some((entry) => entry.action === 'member.photo')).toBe(true);
  });
});

describe('renewal date helper', () => {
  it('preserves a consecutive renewal after an active period', () => {
    expect(getRenewalStartDate('2026-12-30', '2026-12-21')).toBe('2026-12-31');
  });
});
