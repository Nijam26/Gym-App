import { statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeImage,
  type IpcMainInvokeEvent,
  type SaveDialogOptions,
  type OpenDialogOptions
} from 'electron';
import { z } from 'zod';
import { getDb } from '../database/connection';
import { writeAudit } from '../database/helpers';
import { AppError, asPublicError } from '../errors';
import { hasAnyPermission, type Permission } from '@shared/permissions';
import {
  attendanceCheckInSchema,
  attendanceFiltersSchema,
  auditFiltersSchema,
  cancelSubscriptionSchema,
  equipmentMaintenanceSchema,
  equipmentSchema,
  expenseCategorySchema,
  expenseCategoryUpdateSchema,
  expenseListFiltersSchema,
  expenseSchema,
  idPayloadSchema,
  loginSchema,
  memberCreateSchema,
  memberFiltersSchema,
  memberUpdateSchema,
  paymentCreateSchema,
  paymentListFiltersSchema,
  planSchema,
  reportRangeSchema,
  roleSchema,
  roleUpdateSchema,
  salaryPaymentSchema,
  settingsSchema,
  setupSchema,
  staffSchema,
  subscriptionCreateSchema,
  subscriptionListFiltersSchema,
  suspendSubscriptionSchema,
  trainerAssignSchema,
  trainerSchema,
  trainerUnassignSchema,
  trainerUpdateSchema,
  userCreateSchema,
  userUpdateSchema
} from '@shared/schemas';
import type { SessionUser } from '@shared/types';
import {
  getSetupStatus,
  loadSessionUser,
  logLogout,
  login,
  setupOwner
} from '../services/auth.service';
import {
  getMemberDetail,
  createMember,
  exportMembersCsv,
  listMembers,
  removeMemberPhoto,
  setMemberPhoto,
  updateMember
} from '../services/member.service';
import { createPlan, listPlans, updatePlan } from '../services/plan.service';
import {
  cancelSubscription,
  createSubscription,
  getSubscription,
  listSubscriptions,
  resumeSubscription,
  suspendSubscription
} from '../services/subscription.service';
import { createPayment, getPayment, listPayments } from '../services/payment.service';
import { checkIn, checkOut, listAttendance } from '../services/attendance.service';
import {
  assignMemberToTrainer,
  createTrainer,
  listTrainers,
  unassignMemberFromTrainer,
  updateTrainer
} from '../services/trainer.service';
import {
  createStaff,
  listSalaryPayments,
  listStaff,
  paySalary,
  updateStaff
} from '../services/staff.service';
import {
  createExpense,
  createExpenseCategory,
  deleteExpense,
  listExpenseCategories,
  listExpenses,
  updateExpense,
  updateExpenseCategory
} from '../services/expense.service';
import {
  addEquipmentMaintenance,
  createEquipment,
  listEquipment,
  updateEquipment
} from '../services/equipment.service';
import { getDashboardData, getReportData } from '../services/report.service';
import {
  createRole,
  createUser,
  listAuditLogs,
  listRoles,
  listUsers,
  readSettings,
  updateRole,
  updateSettings,
  updateUser
} from '../services/admin.service';
import {
  createBackup,
  defaultBackupDirectory,
  defaultBackupName,
  getDatabaseInfo,
  restoreBackup
} from '../services/backup.service';

type Access = Permission | Permission[] | 'public' | 'authenticated';
type Handler<T> = (payload: unknown, user: SessionUser | null, event: IpcMainInvokeEvent) => T | Promise<T>;

const updatePayload = <T extends z.ZodType>(schema: T) =>
  z.object({
    id: idPayloadSchema.shape.id,
    input: schema
  });

function ensureExtension(filePath: string, extension: string): string {
  return filePath.toLowerCase().endsWith(extension) ? filePath : `${filePath}${extension}`;
}

export function registerIpcHandlers(getMainWindow: () => BrowserWindow | null): void {
  let sessionUserId: string | null = null;

  function requireAccess(access: Access): SessionUser | null {
    if (access === 'public') return null;
    const user = loadSessionUser(sessionUserId);
    if (!user) {
      sessionUserId = null;
      throw new AppError('Your session has ended. Please sign in again.', 'AUTH_REQUIRED');
    }
    if (access === 'authenticated') return user;
    const required = Array.isArray(access) ? access : [access];
    if (!hasAnyPermission(user.permissions, required)) {
      throw new AppError('You do not have permission to perform this action.', 'FORBIDDEN');
    }
    return user;
  }

  function handle<T>(channel: string, access: Access, handler: Handler<T>): void {
    ipcMain.handle(channel, async (event, payload: unknown) => {
      try {
        const mainWindow = getMainWindow();
        if (mainWindow && event.sender !== mainWindow.webContents) {
          throw new AppError('This request did not come from the GYMFlow window.', 'FORBIDDEN');
        }
        const user = requireAccess(access);
        const data = await handler(payload, user, event);
        return { ok: true, data };
      } catch (error) {
        return { ok: false, error: asPublicError(error) };
      }
    });
  }

  const runWithUser = <T>(user: SessionUser | null, fn: (userId: string) => T): T => {
    if (!user) throw new AppError('Sign in to continue.', 'AUTH_REQUIRED');
    return fn(user.id);
  };

  // ---------------------------------------------------------------- auth
  handle('auth:setup-status', 'public', () => getSetupStatus());
  handle('auth:setup', 'public', (payload) => {
    const user = setupOwner(setupSchema.parse(payload));
    sessionUserId = user.id;
    return user;
  });
  handle('auth:login', 'public', (payload) => {
    const user = login(loginSchema.parse(payload));
    sessionUserId = user.id;
    return user;
  });
  handle('auth:logout', 'public', () => {
    const user = loadSessionUser(sessionUserId);
    if (user) logLogout(user.id);
    sessionUserId = null;
  });
  handle('auth:me', 'public', () => loadSessionUser(sessionUserId));

  // ------------------------------------------------------------- members
  handle('members:list', 'members.view', (payload) => listMembers(memberFiltersSchema.parse(payload)));
  handle('members:get', 'members.view', (payload) => getMemberDetail(idPayloadSchema.parse(payload).id));
  handle('members:create', 'members.manage', (payload, user) => {
    const input = memberCreateSchema.parse(payload);
    return runWithUser(user, (userId) => createMember(input, userId));
  });
  handle('members:update', 'members.manage', (payload, user) => {
    const { id, input } = updatePayload(memberUpdateSchema).parse(payload);
    return runWithUser(user, (userId) => updateMember(id, input, userId));
  });
  handle('members:choose-photo', 'members.manage', async (payload, user, event) => {
    const { id } = idPayloadSchema.parse(payload);
    const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined;
    const options: OpenDialogOptions = {
      title: 'Choose a member photo',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }]
    };
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    const sourcePath = result.filePaths[0]!;
    if (statSync(sourcePath).size > 15 * 1024 * 1024) {
      throw new AppError('Choose an image smaller than 15 MB.', 'PHOTO_TOO_LARGE');
    }
    let image = nativeImage.createFromPath(sourcePath);
    if (image.isEmpty()) {
      throw new AppError('That file could not be read as an image. Try a JPG, PNG or WebP photo.', 'INVALID_PHOTO');
    }
    const size = image.getSize();
    const ratio = Math.min(1, 512 / Math.max(size.width, size.height));
    if (ratio < 1) {
      image = image.resize({
        width: Math.max(1, Math.round(size.width * ratio)),
        height: Math.max(1, Math.round(size.height * ratio)),
        quality: 'good'
      });
    }
    const jpeg = image.toJPEG(82);
    return runWithUser(user, (userId) => setMemberPhoto(id, jpeg, 'image/jpeg', userId));
  });
  handle('members:remove-photo', 'members.manage', (payload, user) => {
    const { id } = idPayloadSchema.parse(payload);
    return runWithUser(user, (userId) => removeMemberPhoto(id, userId));
  });
  handle('members:export-csv', 'members.view', async (payload, user, event) => {
    const filters = memberFiltersSchema.parse(payload);
    const content = exportMembersCsv(filters);
    const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined;
    const options: SaveDialogOptions = {
      title: 'Export member list',
      defaultPath: join(app.getPath('documents'), `GYMFlow-Members-${new Date().toISOString().slice(0, 10)}.csv`),
      filters: [{ name: 'CSV spreadsheet', extensions: ['csv'] }]
    };
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { canceled: true };
    const target = ensureExtension(result.filePath, '.csv');
    writeFileSync(target, content, 'utf8');
    writeAudit(getDb(), {
      userId: user?.id,
      action: 'members.export',
      entityType: 'member',
      summary: `Exported member list to ${target}`
    });
    return { canceled: false, path: target };
  });

  // --------------------------------------------------------------- plans
  handle('plans:list', 'plans.view', () => listPlans());
  handle('plans:create', 'plans.manage', (payload, user) => {
    const input = planSchema.parse(payload);
    return runWithUser(user, (userId) => createPlan(input, userId));
  });
  handle('plans:update', 'plans.manage', (payload, user) => {
    const { id, input } = updatePayload(planSchema.partial()).parse(payload);
    return runWithUser(user, (userId) => updatePlan(id, input, userId));
  });

  // ------------------------------------------------------- subscriptions
  handle('subscriptions:list', 'subscriptions.view', (payload) =>
    listSubscriptions(subscriptionListFiltersSchema.parse(payload))
  );
  handle('subscriptions:get', 'subscriptions.view', (payload) => getSubscription(idPayloadSchema.parse(payload).id));
  handle('subscriptions:create', 'subscriptions.manage', (payload, user) => {
    const input = subscriptionCreateSchema.parse(payload);
    return runWithUser(user, (userId) => createSubscription(input, userId));
  });
  handle('subscriptions:suspend', 'subscriptions.manage', (payload, user) => {
    const input = suspendSubscriptionSchema.parse(payload);
    return runWithUser(user, (userId) => suspendSubscription(input, userId));
  });
  handle('subscriptions:resume', 'subscriptions.manage', (payload, user) => {
    const { id } = idPayloadSchema.parse(payload);
    return runWithUser(user, (userId) => resumeSubscription(id, userId));
  });
  handle('subscriptions:cancel', 'subscriptions.manage', (payload, user) => {
    const input = cancelSubscriptionSchema.parse(payload);
    return runWithUser(user, (userId) => cancelSubscription(input, userId));
  });

  // ------------------------------------------------------------ payments
  handle('payments:list', 'payments.view', (payload) => listPayments(paymentListFiltersSchema.parse(payload)));
  handle('payments:get', 'payments.view', (payload) => getPayment(idPayloadSchema.parse(payload).id));
  handle('payments:create', 'payments.manage', (payload, user) => {
    const input = paymentCreateSchema.parse(payload);
    return runWithUser(user, (userId) => createPayment(input, userId));
  });

  // ---------------------------------------------------------- attendance
  handle('attendance:list', 'attendance.view', (payload) => listAttendance(attendanceFiltersSchema.parse(payload)));
  handle('attendance:check-in', 'attendance.manage', (payload, user) => {
    const input = attendanceCheckInSchema.parse(payload);
    return runWithUser(user, (userId) => checkIn(input, userId));
  });
  handle('attendance:check-out', 'attendance.manage', (payload, user) => {
    const { id } = idPayloadSchema.parse(payload);
    return runWithUser(user, (userId) => checkOut(id, userId));
  });

  // ------------------------------------------------------------ trainers
  handle('trainers:list', 'trainers.view', () => listTrainers());
  handle('trainers:create', 'trainers.manage', (payload, user) => {
    const input = trainerSchema.parse(payload);
    return runWithUser(user, (userId) => createTrainer(input, userId));
  });
  handle('trainers:update', 'trainers.manage', (payload, user) => {
    const { id, input } = updatePayload(trainerUpdateSchema).parse(payload);
    return runWithUser(user, (userId) => updateTrainer(id, input, userId));
  });
  handle('trainers:assign', 'trainers.manage', (payload, user) => {
    const input = trainerAssignSchema.parse(payload);
    return runWithUser(user, (userId) => assignMemberToTrainer(input.trainerId, input.memberId, userId));
  });
  handle('trainers:unassign', 'trainers.manage', (payload, user) => {
    const input = trainerUnassignSchema.parse(payload);
    runWithUser(user, (userId) => unassignMemberFromTrainer(input.assignmentId, userId));
  });

  // --------------------------------------------------------------- staff
  handle('staff:list', 'staff.view', () => listStaff());
  handle('staff:create', 'staff.manage', (payload, user) => {
    const input = staffSchema.parse(payload);
    return runWithUser(user, (userId) => createStaff(input, userId));
  });
  handle('staff:update', 'staff.manage', (payload, user) => {
    const { id, input } = updatePayload(staffSchema.partial()).parse(payload);
    return runWithUser(user, (userId) => updateStaff(id, input, userId));
  });
  handle('staff:salaries', 'staff.view', (payload) => {
    const parsed = z.object({ staffId: z.string().min(1).optional() }).optional().parse(payload);
    return listSalaryPayments(parsed?.staffId);
  });
  handle('staff:pay-salary', 'staff.manage', (payload, user) => {
    const input = salaryPaymentSchema.parse(payload);
    return runWithUser(user, (userId) => paySalary(input, userId));
  });

  // ------------------------------------------------------------ expenses
  handle('expenses:list', 'expenses.view', (payload) => listExpenses(expenseListFiltersSchema.parse(payload)));
  handle('expenses:categories', 'expenses.view', () => listExpenseCategories());
  handle('expenses:create-category', 'expenses.manage', (payload, user) => {
    const input = expenseCategorySchema.parse(payload);
    return runWithUser(user, (userId) => createExpenseCategory(input.name, userId));
  });
  handle('expenses:update-category', 'expenses.manage', (payload, user) => {
    const { id, input } = updatePayload(expenseCategoryUpdateSchema).parse(payload);
    return runWithUser(user, (userId) => updateExpenseCategory(id, input, userId));
  });
  handle('expenses:create', 'expenses.manage', (payload, user) => {
    const input = expenseSchema.parse(payload);
    return runWithUser(user, (userId) => createExpense(input, userId));
  });
  handle('expenses:update', 'expenses.manage', (payload, user) => {
    const { id, input } = updatePayload(expenseSchema.partial()).parse(payload);
    return runWithUser(user, (userId) => updateExpense(id, input, userId));
  });
  handle('expenses:delete', 'expenses.manage', (payload, user) => {
    const { id } = idPayloadSchema.parse(payload);
    return runWithUser(user, (userId) => deleteExpense(id, userId));
  });

  // ----------------------------------------------------------- equipment
  handle('equipment:list', 'equipment.view', () => listEquipment());
  handle('equipment:create', 'equipment.manage', (payload, user) => {
    const input = equipmentSchema.parse(payload);
    return runWithUser(user, (userId) => createEquipment(input, userId));
  });
  handle('equipment:update', 'equipment.manage', (payload, user) => {
    const { id, input } = updatePayload(equipmentSchema.partial()).parse(payload);
    return runWithUser(user, (userId) => updateEquipment(id, input, userId));
  });
  handle('equipment:add-maintenance', 'equipment.manage', (payload, user) => {
    const input = equipmentMaintenanceSchema.parse(payload);
    return runWithUser(user, (userId) => addEquipmentMaintenance(input, userId));
  });

  // ------------------------------------------------------------- reports
  handle('reports:dashboard', 'dashboard.view', () => getDashboardData());
  handle('reports:data', 'reports.view', (payload) => getReportData(reportRangeSchema.parse(payload)));

  // ------------------------------------------------------------ settings
  handle('settings:get', 'authenticated', () => readSettings());
  handle('settings:update', 'settings.manage', (payload, user) => {
    const input = settingsSchema.parse(payload);
    return runWithUser(user, (userId) => updateSettings(input, userId));
  });
  handle('settings:backup', 'backup.manage', async (_payload, user, event) => {
    const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined;
    const options: SaveDialogOptions = {
      title: 'Create a GYMFlow backup',
      defaultPath: join(defaultBackupDirectory(), defaultBackupName()),
      filters: [{ name: 'GYMFlow backup', extensions: ['db'] }]
    };
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { canceled: true };
    const target = ensureExtension(result.filePath, '.db');
    const backup = await createBackup(target);
    writeAudit(getDb(), {
      userId: user?.id,
      action: 'database.backup',
      entityType: 'database',
      summary: `Created database backup ${target}`
    });
    return { canceled: false, result: backup };
  });
  handle('settings:restore', 'restore.manage', async (_payload, _user, event) => {
    const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined;
    const options: OpenDialogOptions = {
      title: 'Restore a GYMFlow backup',
      defaultPath: defaultBackupDirectory(),
      properties: ['openFile'],
      filters: [{ name: 'GYMFlow backup', extensions: ['db'] }]
    };
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return { canceled: true };
    const restored = await restoreBackup(result.filePaths[0]!);
    sessionUserId = null;
    return { canceled: false, result: restored };
  });
  handle('settings:database-info', ['backup.manage', 'restore.manage', 'settings.view'], () => getDatabaseInfo());

  // --------------------------------------------------------------- users
  handle('users:list', 'users.manage', () => listUsers());
  handle('users:create', 'users.manage', (payload, user) => {
    const input = userCreateSchema.parse(payload);
    return runWithUser(user, (userId) => createUser(input, userId));
  });
  handle('users:update', 'users.manage', (payload, user) => {
    const { id, input } = updatePayload(userUpdateSchema).parse(payload);
    return runWithUser(user, (userId) => updateUser(id, input, userId));
  });

  // --------------------------------------------------------------- roles
  handle('roles:list', ['roles.manage', 'users.manage'], () => listRoles());
  handle('roles:create', 'roles.manage', (payload, user) => {
    const input = roleSchema.parse(payload);
    return runWithUser(user, (userId) => createRole(input, userId));
  });
  handle('roles:update', 'roles.manage', (payload, user) => {
    const { id, input } = updatePayload(roleUpdateSchema).parse(payload);
    return runWithUser(user, (userId) => updateRole(id, input, userId));
  });

  // --------------------------------------------------------------- audit
  handle('audit:list', 'audit.view', (payload) => listAuditLogs(auditFiltersSchema.parse(payload)));
}
