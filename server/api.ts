import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import express, { type Request, type Response, type Router } from 'express';
import { z } from 'zod';
import { hasAnyPermission, type Permission } from '../shared/permissions';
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
  trainerSalaryPaymentSchema,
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
} from '../shared/schemas';
import type { SessionUser } from '../shared/types';
import { AppError, asPublicError } from './errors';
import { getDb, getDbPath } from './database/connection';
import { writeAudit } from './database/helpers';
import { getSetupStatus, loadSessionUser, logLogout, login, setupOwner } from './services/auth.service';
import {
  createMember,
  exportMembersCsv,
  getMemberDetail,
  listMembers,
  removeMemberPhoto,
  setMemberPhoto,
  updateMember
} from './services/member.service';
import { createPlan, listPlans, updatePlan } from './services/plan.service';
import {
  cancelSubscription,
  createSubscription,
  getSubscription,
  listSubscriptions,
  resumeSubscription,
  suspendSubscription
} from './services/subscription.service';
import { createPayment, getPayment, listPayments } from './services/payment.service';
import { checkIn, checkOut, listAttendance } from './services/attendance.service';
import {
  assignMemberToTrainer,
  createTrainer,
  listTrainerSalaryPayments,
  listTrainers,
  payTrainerSalary,
  unassignMemberFromTrainer,
  updateTrainer
} from './services/trainer.service';
import { createStaff, listSalaryPayments, listStaff, paySalary, updateStaff } from './services/staff.service';
import {
  createExpense,
  createExpenseCategory,
  deleteExpense,
  listExpenseCategories,
  listExpenses,
  updateExpense,
  updateExpenseCategory
} from './services/expense.service';
import {
  addEquipmentMaintenance,
  createEquipment,
  listEquipment,
  updateEquipment
} from './services/equipment.service';
import { getDashboardData, getReportData } from './services/report.service';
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
} from './services/admin.service';
import {
  createBackup,
  defaultBackupDirectory,
  defaultBackupName,
  getDatabaseInfo,
  restoreBackup
} from './services/backup.service';

type Access = Permission | Permission[] | 'public' | 'authenticated';

interface HandlerContext {
  req: Request;
  res: Response;
  user: SessionUser | null;
}

interface RpcHandler {
  access: Access;
  run: (payload: unknown, context: HandlerContext) => unknown | Promise<unknown>;
}

const SESSION_COOKIE = 'gymflow_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const updatePayload = <T extends z.ZodType>(schema: T) =>
  z.object({
    id: idPayloadSchema.shape.id,
    input: schema
  });

function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

function queryString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function httpErrorStatus(error: unknown): number {
  if (error instanceof AppError) {
    if (error.code === 'AUTH_REQUIRED') return 401;
    if (error.code === 'FORBIDDEN') return 403;
    if (error.code === 'NOT_FOUND') return 404;
  }
  return 400;
}

export function createApiRouter(): Router {
  const router = express.Router();
  const sessions = new Map<string, { userId: string; expiresAt: number }>();
  const handlers = new Map<string, RpcHandler>();

  function register(channel: string, access: Access, run: RpcHandler['run']): void {
    handlers.set(channel, { access, run });
  }

  function sessionToken(req: Request): string | null {
    return parseCookies(req.headers.cookie)[SESSION_COOKIE] ?? null;
  }

  function setSession(res: Response, userId: string): void {
    const token = randomBytes(32).toString('hex');
    sessions.set(token, { userId, expiresAt: Date.now() + SESSION_TTL_MS });
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: false,
      path: '/',
      maxAge: SESSION_TTL_MS
    });
  }

  function clearSession(req: Request, res: Response): void {
    const token = sessionToken(req);
    if (token) sessions.delete(token);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  function currentUser(req: Request): SessionUser | null {
    const token = sessionToken(req);
    if (!token) return null;
    const session = sessions.get(token);
    if (!session) return null;
    if (session.expiresAt <= Date.now()) {
      sessions.delete(token);
      return null;
    }
    const user = loadSessionUser(session.userId);
    if (!user) {
      sessions.delete(token);
      return null;
    }
    return user;
  }

  function requireAccess(access: Access, req: Request): SessionUser | null {
    const user = currentUser(req);
    if (access === 'public') return user;
    if (!user) throw new AppError('Your session has ended. Please sign in again.', 'AUTH_REQUIRED');
    if (access === 'authenticated') return user;
    const required = Array.isArray(access) ? access : [access];
    if (!hasAnyPermission(user.permissions, required)) {
      throw new AppError('You do not have permission to perform this action.', 'FORBIDDEN');
    }
    return user;
  }

  function userIdOf(context: HandlerContext): string {
    if (!context.user) throw new AppError('Sign in to continue.', 'AUTH_REQUIRED');
    return context.user.id;
  }

  function sendHttpError(res: Response, error: unknown): void {
    res.status(httpErrorStatus(error)).json({ ok: false, error: asPublicError(error) });
  }

  router.post('/rpc', express.json({ limit: '20mb' }), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const { channel, payload } = (req.body ?? {}) as { channel?: unknown; payload?: unknown };
      if (typeof channel !== 'string') throw new AppError('Invalid API request.', 'INVALID_REQUEST');
      const handler = handlers.get(channel);
      if (!handler) throw new AppError('This API method does not exist.', 'UNKNOWN_METHOD');
      const user = requireAccess(handler.access, req);
      const data = await handler.run(payload, { req, res, user });
      res.json({ ok: true, data: data === undefined ? null : data });
    } catch (error) {
      res.json({ ok: false, error: asPublicError(error) });
    }
  });

  // ---------------------------------------------------------------- auth
  register('auth:setup-status', 'public', () => getSetupStatus());
  register('auth:setup', 'public', (payload, context) => {
    const user = setupOwner(setupSchema.parse(payload));
    setSession(context.res, user.id);
    return user;
  });
  register('auth:login', 'public', (payload, context) => {
    const user = login(loginSchema.parse(payload));
    setSession(context.res, user.id);
    return user;
  });
  register('auth:logout', 'public', (_payload, context) => {
    const user = context.user;
    if (user) logLogout(user.id);
    clearSession(context.req, context.res);
    return undefined;
  });
  register('auth:me', 'public', (_payload, context) => context.user);

  // ------------------------------------------------------------- members
  register('members:list', 'members.view', (payload) => listMembers(memberFiltersSchema.parse(payload)));
  register('members:get', 'members.view', (payload) => getMemberDetail(idPayloadSchema.parse(payload).id));
  register('members:create', 'members.manage', (payload, context) => {
    const input = memberCreateSchema.parse(payload);
    return createMember(input, userIdOf(context));
  });
  register('members:update', 'members.manage', (payload, context) => {
    const { id, input } = updatePayload(memberUpdateSchema).parse(payload);
    return updateMember(id, input, userIdOf(context));
  });
  register('members:set-photo', 'members.manage', (payload, context) => {
    const input = z
      .object({ id: idPayloadSchema.shape.id, dataBase64: z.string().min(1).max(12_000_000) })
      .parse(payload);
    const cleanBase64 = input.dataBase64.includes(',') ? input.dataBase64.split(',').pop()! : input.dataBase64;
    return setMemberPhoto(input.id, Buffer.from(cleanBase64, 'base64'), 'image/jpeg', userIdOf(context));
  });
  register('members:remove-photo', 'members.manage', (payload, context) => {
    const { id } = idPayloadSchema.parse(payload);
    return removeMemberPhoto(id, userIdOf(context));
  });

  router.get('/members/export-csv', (req, res) => {
    try {
      const user = requireAccess('members.view', req);
      const filters = memberFiltersSchema.parse({
        q: queryString(req.query.q),
        status: queryString(req.query.status),
        sort: queryString(req.query.sort)
      });
      const csv = exportMembersCsv(filters);
      const filename = `GYMFlow-Members-${new Date().toISOString().slice(0, 10)}.csv`;
      writeAudit(getDb(), {
        userId: user?.id,
        action: 'members.export',
        entityType: 'member',
        summary: 'Exported the member list as a CSV download'
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Filename', filename);
      res.setHeader('Cache-Control', 'no-store');
      res.send(csv);
    } catch (error) {
      sendHttpError(res, error);
    }
  });

  // --------------------------------------------------------------- plans
  register('plans:list', 'plans.view', () => listPlans());
  register('plans:create', 'plans.manage', (payload, context) => {
    const input = planSchema.parse(payload);
    return createPlan(input, userIdOf(context));
  });
  register('plans:update', 'plans.manage', (payload, context) => {
    const { id, input } = updatePayload(planSchema.partial()).parse(payload);
    return updatePlan(id, input, userIdOf(context));
  });

  // ------------------------------------------------------- subscriptions
  register('subscriptions:list', 'subscriptions.view', (payload) =>
    listSubscriptions(subscriptionListFiltersSchema.parse(payload))
  );
  register('subscriptions:get', 'subscriptions.view', (payload) => getSubscription(idPayloadSchema.parse(payload).id));
  register('subscriptions:create', 'subscriptions.manage', (payload, context) => {
    const input = subscriptionCreateSchema.parse(payload);
    return createSubscription(input, userIdOf(context));
  });
  register('subscriptions:suspend', 'subscriptions.manage', (payload, context) => {
    const input = suspendSubscriptionSchema.parse(payload);
    return suspendSubscription(input, userIdOf(context));
  });
  register('subscriptions:resume', 'subscriptions.manage', (payload, context) => {
    const { id } = idPayloadSchema.parse(payload);
    return resumeSubscription(id, userIdOf(context));
  });
  register('subscriptions:cancel', 'subscriptions.manage', (payload, context) => {
    const input = cancelSubscriptionSchema.parse(payload);
    return cancelSubscription(input, userIdOf(context));
  });

  // ------------------------------------------------------------ payments
  register('payments:list', 'payments.view', (payload) => listPayments(paymentListFiltersSchema.parse(payload)));
  register('payments:get', 'payments.view', (payload) => getPayment(idPayloadSchema.parse(payload).id));
  register('payments:create', 'payments.manage', (payload, context) => {
    const input = paymentCreateSchema.parse(payload);
    return createPayment(input, userIdOf(context));
  });

  // ---------------------------------------------------------- attendance
  register('attendance:list', 'attendance.view', (payload) => listAttendance(attendanceFiltersSchema.parse(payload)));
  register('attendance:check-in', 'attendance.manage', (payload, context) => {
    const input = attendanceCheckInSchema.parse(payload);
    return checkIn(input, userIdOf(context));
  });
  register('attendance:check-out', 'attendance.manage', (payload, context) => {
    const { id } = idPayloadSchema.parse(payload);
    return checkOut(id, userIdOf(context));
  });

  // ------------------------------------------------------------ trainers
  register('trainers:list', 'trainers.view', () => listTrainers());
  register('trainers:create', 'trainers.manage', (payload, context) => {
    const input = trainerSchema.parse(payload);
    return createTrainer(input, userIdOf(context));
  });
  register('trainers:update', 'trainers.manage', (payload, context) => {
    const { id, input } = updatePayload(trainerUpdateSchema).parse(payload);
    return updateTrainer(id, input, userIdOf(context));
  });
  register('trainers:assign', 'trainers.manage', (payload, context) => {
    const input = trainerAssignSchema.parse(payload);
    return assignMemberToTrainer(input.trainerId, input.memberId, userIdOf(context));
  });
  register('trainers:unassign', 'trainers.manage', (payload, context) => {
    const input = trainerUnassignSchema.parse(payload);
    return unassignMemberFromTrainer(input.assignmentId, userIdOf(context));
  });
  register('trainers:salaries', 'trainers.view', (payload) => {
    const parsed = z.object({ trainerId: z.string().min(1).optional() }).optional().parse(payload);
    return listTrainerSalaryPayments(parsed?.trainerId);
  });
  register('trainers:pay-salary', 'trainers.manage', (payload, context) => {
    const input = trainerSalaryPaymentSchema.parse(payload);
    return payTrainerSalary(input, userIdOf(context));
  });

  // --------------------------------------------------------------- staff
  register('staff:list', 'staff.view', () => listStaff());
  register('staff:create', 'staff.manage', (payload, context) => {
    const input = staffSchema.parse(payload);
    return createStaff(input, userIdOf(context));
  });
  register('staff:update', 'staff.manage', (payload, context) => {
    const { id, input } = updatePayload(staffSchema.partial()).parse(payload);
    return updateStaff(id, input, userIdOf(context));
  });
  register('staff:salaries', 'staff.view', (payload) => {
    const parsed = z.object({ staffId: z.string().min(1).optional() }).optional().parse(payload);
    return listSalaryPayments(parsed?.staffId);
  });
  register('staff:pay-salary', 'staff.manage', (payload, context) => {
    const input = salaryPaymentSchema.parse(payload);
    return paySalary(input, userIdOf(context));
  });

  // ------------------------------------------------------------ expenses
  register('expenses:list', 'expenses.view', (payload) => listExpenses(expenseListFiltersSchema.parse(payload)));
  register('expenses:categories', 'expenses.view', () => listExpenseCategories());
  register('expenses:create-category', 'expenses.manage', (payload, context) => {
    const input = expenseCategorySchema.parse(payload);
    return createExpenseCategory(input.name, userIdOf(context));
  });
  register('expenses:update-category', 'expenses.manage', (payload, context) => {
    const { id, input } = updatePayload(expenseCategoryUpdateSchema).parse(payload);
    return updateExpenseCategory(id, input, userIdOf(context));
  });
  register('expenses:create', 'expenses.manage', (payload, context) => {
    const input = expenseSchema.parse(payload);
    return createExpense(input, userIdOf(context));
  });
  register('expenses:update', 'expenses.manage', (payload, context) => {
    const { id, input } = updatePayload(expenseSchema.partial()).parse(payload);
    return updateExpense(id, input, userIdOf(context));
  });
  register('expenses:delete', 'expenses.manage', (payload, context) => {
    const { id } = idPayloadSchema.parse(payload);
    return deleteExpense(id, userIdOf(context));
  });

  // ----------------------------------------------------------- equipment
  register('equipment:list', 'equipment.view', () => listEquipment());
  register('equipment:create', 'equipment.manage', (payload, context) => {
    const input = equipmentSchema.parse(payload);
    return createEquipment(input, userIdOf(context));
  });
  register('equipment:update', 'equipment.manage', (payload, context) => {
    const { id, input } = updatePayload(equipmentSchema.partial()).parse(payload);
    return updateEquipment(id, input, userIdOf(context));
  });
  register('equipment:add-maintenance', 'equipment.manage', (payload, context) => {
    const input = equipmentMaintenanceSchema.parse(payload);
    return addEquipmentMaintenance(input, userIdOf(context));
  });

  // ------------------------------------------------------------- reports
  register('reports:dashboard', 'dashboard.view', () => getDashboardData());
  register('reports:data', 'reports.view', (payload) => getReportData(reportRangeSchema.parse(payload)));

  // ------------------------------------------------------------ settings
  register('settings:get', 'authenticated', () => readSettings());
  register('settings:update', 'settings.manage', (payload, context) => {
    const input = settingsSchema.parse(payload);
    return updateSettings(input, userIdOf(context));
  });
  register('settings:database-info', ['backup.manage', 'restore.manage', 'settings.view'], () => getDatabaseInfo());

  router.get('/settings/backup', async (req, res) => {
    try {
      const user = requireAccess('backup.manage', req);
      const directory = defaultBackupDirectory();
      const stamp = defaultBackupName();
      let target = join(directory, stamp);
      let counter = 1;
      while (existsSync(target)) {
        target = join(directory, stamp.replace(/\.db$/, `-${counter}.db`));
        counter += 1;
      }
      const backup = await createBackup(target);
      if (user) {
        writeAudit(getDb(), {
          userId: user.id,
          action: 'database.backup',
          entityType: 'database',
          summary: `Created database backup ${backup.path}`
        });
      }
      res.setHeader('X-Backup-Path', backup.path);
      res.setHeader('X-Backup-Size', String(backup.sizeBytes));
      res.setHeader('X-Filename', basename(backup.path));
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${basename(backup.path)}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(readFileSync(backup.path));
    } catch (error) {
      sendHttpError(res, error);
    }
  });

  router.post('/settings/restore', express.raw({ type: 'application/octet-stream', limit: '200mb' }), async (req, res) => {
    let tempPath: string | null = null;
    try {
      requireAccess('restore.manage', req);
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        throw new AppError('Choose a backup file to restore.', 'BACKUP_NOT_FOUND');
      }
      const uploadDirectory = join(dirname(getDbPath()), 'uploads');
      mkdirSync(uploadDirectory, { recursive: true });
      tempPath = join(uploadDirectory, `restore-${randomUUID()}.db`);
      writeFileSync(tempPath, req.body);
      const result = await restoreBackup(tempPath);
      sessions.clear();
      res.clearCookie(SESSION_COOKIE, { path: '/' });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, data: result });
    } catch (error) {
      sendHttpError(res, error);
    } finally {
      if (tempPath) rmSync(tempPath, { force: true });
    }
  });

  // --------------------------------------------------------------- users
  register('users:list', 'users.manage', () => listUsers());
  register('users:create', 'users.manage', (payload, context) => {
    const input = userCreateSchema.parse(payload);
    return createUser(input, userIdOf(context));
  });
  register('users:update', 'users.manage', (payload, context) => {
    const { id, input } = updatePayload(userUpdateSchema).parse(payload);
    return updateUser(id, input, userIdOf(context));
  });

  // --------------------------------------------------------------- roles
  register('roles:list', ['roles.manage', 'users.manage'], () => listRoles());
  register('roles:create', 'roles.manage', (payload, context) => {
    const input = roleSchema.parse(payload);
    return createRole(input, userIdOf(context));
  });
  register('roles:update', 'roles.manage', (payload, context) => {
    const { id, input } = updatePayload(roleUpdateSchema).parse(payload);
    return updateRole(id, input, userIdOf(context));
  });

  // --------------------------------------------------------------- audit
  register('audit:list', 'audit.view', (payload) => listAuditLogs(auditFiltersSchema.parse(payload)));

  router.use((_req, res) => {
    res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'API route not found.' } });
  });

  router.use((error: unknown, _req: Request, res: Response, _next: unknown) => {
    if (res.headersSent) return;
    sendHttpError(res, error);
  });

  return router;
}
