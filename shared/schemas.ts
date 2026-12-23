import { z } from 'zod';
import { EQUIPMENT_CONDITIONS, GENDER_OPTIONS, PAYMENT_METHODS, STAFF_STATUSES } from './constants';
import { isValidDateOnly } from './dates';
import { ALL_PERMISSIONS } from './permissions';

const id = z.string().trim().min(1, 'Required').max(80);
const name = (label: string, max = 120) => z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);
const requiredText = (label: string, max = 500) => z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);
const optionalText = (max = 1000) =>
  z
    .string()
    .trim()
    .max(max, 'Text is too long')
    .nullish()
    .transform((value) => (value ? value : null));
const optionalEmail = z
  .string()
  .trim()
  .max(180)
  .nullish()
  .transform((value) => (value ? value : null))
  .refine((value) => value === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Enter a valid email address');
const phone = z
  .string()
  .trim()
  .min(6, 'Enter a valid phone number')
  .max(24, 'Phone number is too long')
  .regex(/^[+\d][\d\s\-()]*$/, 'Use digits, spaces, +, - or parentheses only');
const optionalPhone = z
  .string()
  .trim()
  .nullish()
  .transform((value) => (value ? value : null))
  .refine((value) => value === null || /^[+\d][\d\s\-()]{5,23}$/.test(value), 'Enter a valid phone number');
const dateOnly = (label: string) =>
  z
    .string()
    .refine((value) => isValidDateOnly(value), `${label} must be a valid date`);
const optionalDateOnly = (label: string) =>
  z
    .string()
    .trim()
    .nullish()
    .transform((value) => (value ? value : null))
    .refine((value) => value === null || isValidDateOnly(value), `${label} must be a valid date`);
const timestamp = (label: string) =>
  z
    .string()
    .refine((value) => !Number.isNaN(new Date(value).getTime()), `${label} must be a valid date and time`);
const paisa = z.number().int('Amount must be a whole number of paisa').min(0, 'Amount cannot be negative').max(9_999_999_999_999);
const positivePaisa = z.number().int('Amount must be a whole number of paisa').positive('Amount must be greater than zero').max(9_999_999_999_999);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm time');
const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use a YYYY-MM month');

export const setupSchema = z.object({
  gymName: name('Gym name', 120),
  fullName: name('Your name', 120),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(40, 'Username is too long')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dots, dashes or underscores only'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
  seedStarterPlans: z.boolean().optional()
});

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required').max(80),
  password: z.string().min(1, 'Password is required').max(200)
});

export const memberCreateSchema = z.object({
  fullName: name('Full name', 140),
  phone,
  email: optionalEmail,
  gender: z.enum(GENDER_OPTIONS).nullish().transform((value) => value ?? null),
  dateOfBirth: optionalDateOnly('Date of birth'),
  address: optionalText(500),
  emergencyContactName: optionalText(140),
  emergencyContactPhone: optionalPhone,
  notes: optionalText(2000),
  joinedAt: dateOnly('Joining date').optional()
});

export const memberUpdateSchema = memberCreateSchema.omit({ joinedAt: true }).partial();

export const idPayloadSchema = z.object({
  id: id
});

export const memberFiltersSchema = z
  .object({
    q: z.string().trim().max(160).optional(),
    status: z.enum(['active', 'expired', 'suspended', 'upcoming', 'none', 'all']).optional(),
    sort: z.enum(['name', 'joined_desc', 'joined_asc', 'expiry_asc', 'dues_desc']).optional(),
    limit: z.number().int().min(1).max(5000).optional()
  })
  .optional()
  .default({});

export const planSchema = z.object({
  name: name('Plan name', 100),
  description: optionalText(500),
  durationDays: z.number().int('Duration must be whole days').min(1, 'Duration must be at least one day').max(3650, 'Duration is too long'),
  pricePaisa: paisa,
  registrationFeePaisa: paisa,
  isActive: z.boolean().optional()
});

export const initialPaymentSchema = z.object({
  amountPaisa: positivePaisa,
  method: z.enum(PAYMENT_METHODS),
  referenceNumber: optionalText(100),
  paidAt: timestamp('Payment time').optional(),
  notes: optionalText(1000)
});

export const subscriptionCreateSchema = z.object({
  memberId: id,
  planId: id,
  startDate: dateOnly('Start date'),
  discountPaisa: paisa.optional(),
  registrationFeePaisa: paisa.optional(),
  notes: optionalText(1000),
  initialPayment: initialPaymentSchema.nullish().transform((value) => value ?? null),
  idempotencyKey: z.string().trim().min(8).max(120)
});

export const suspendSubscriptionSchema = z.object({
  subscriptionId: id,
  reason: requiredText('Suspension reason', 500)
});

export const cancelSubscriptionSchema = z.object({
  subscriptionId: id,
  reason: requiredText('Cancellation reason', 500)
});

export const subscriptionListFiltersSchema = z
  .object({
    q: z.string().trim().max(160).optional(),
    status: z.enum(['active', 'expired', 'suspended', 'upcoming', 'cancelled', 'all']).optional(),
    planId: z.string().trim().min(1).optional(),
    expiringWithinDays: z.number().int().min(0).max(3650).optional(),
    memberId: z.string().trim().min(1).optional()
  })
  .optional()
  .default({});

export const paymentCreateSchema = z.object({
  memberId: id,
  amountPaisa: positivePaisa,
  method: z.enum(PAYMENT_METHODS),
  referenceNumber: optionalText(100),
  paidAt: timestamp('Payment time').optional(),
  notes: optionalText(1000),
  allocations: z
    .array(
      z.object({
        subscriptionId: id,
        amountPaisa: positivePaisa
      })
    )
    .min(1, 'Allocate the payment to at least one membership'),
  idempotencyKey: z.string().trim().min(8).max(120)
});

export const paymentListFiltersSchema = z
  .object({
    q: z.string().trim().max(160).optional(),
    method: z.enum([...PAYMENT_METHODS, 'all']).optional(),
    from: dateOnly('From date').optional(),
    to: dateOnly('To date').optional(),
    memberId: z.string().trim().min(1).optional()
  })
  .optional()
  .default({});

export const attendanceCheckInSchema = z.object({
  memberId: id,
  notes: optionalText(500)
});

export const attendanceCheckOutSchema = z.object({
  attendanceId: id
});

export const attendanceFiltersSchema = z
  .object({
    date: dateOnly('Date').optional(),
    memberId: z.string().trim().min(1).optional(),
    q: z.string().trim().max(160).optional(),
    from: dateOnly('From date').optional(),
    to: dateOnly('To date').optional()
  })
  .optional()
  .default({});

export const trainerScheduleSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: time,
    endTime: time
  })
  .refine((value) => value.endTime > value.startTime, {
    message: 'End time must be after start time',
    path: ['endTime']
  });

function validateScheduleDays(schedules: Array<{ dayOfWeek: number }>, context: z.RefinementCtx): void {
  const days = new Set<number>();
  for (const schedule of schedules) {
    if (days.has(schedule.dayOfWeek)) {
      context.addIssue({
        code: 'custom',
        message: 'Only one schedule per weekday is supported',
        path: ['schedules']
      });
    }
    days.add(schedule.dayOfWeek);
  }
}

const trainerBaseSchema = z.object({
  fullName: name('Trainer name', 140),
  phone,
  email: optionalEmail,
  specialization: name('Specialization', 160),
  salaryPaisa: paisa,
  hireDate: dateOnly('Hire date'),
  status: z.enum(STAFF_STATUSES),
  notes: optionalText(2000),
  schedules: z.array(trainerScheduleSchema).max(7).default([])
});

export const trainerSchema = trainerBaseSchema.superRefine((value, context) => {
  validateScheduleDays(value.schedules, context);
});

export const trainerUpdateSchema = trainerBaseSchema
  .partial()
  .superRefine((value, context) => {
    if (value.schedules) validateScheduleDays(value.schedules, context);
  });

export const trainerAssignSchema = z.object({
  trainerId: id,
  memberId: id
});

export const trainerUnassignSchema = z.object({
  assignmentId: id
});

export const trainerSalaryPaymentSchema = z.object({
  trainerId: id,
  amountPaisa: positivePaisa,
  period,
  paidAt: timestamp('Payment time'),
  method: z.enum(PAYMENT_METHODS),
  notes: optionalText(1000)
});

export const staffSchema = z.object({
  fullName: name('Staff name', 140),
  position: name('Position', 100),
  phone,
  email: optionalEmail,
  salaryPaisa: paisa,
  hireDate: dateOnly('Hire date'),
  status: z.enum(STAFF_STATUSES),
  notes: optionalText(2000)
});

export const salaryPaymentSchema = z.object({
  staffId: id,
  amountPaisa: positivePaisa,
  period,
  paidAt: timestamp('Payment time'),
  method: z.enum(PAYMENT_METHODS),
  notes: optionalText(1000)
});

export const expenseCategorySchema = z.object({
  name: name('Category name', 80)
});

export const expenseCategoryUpdateSchema = z
  .object({
    name: name('Category name', 80).optional(),
    isActive: z.boolean().optional()
  })
  .refine((value) => value.name !== undefined || value.isActive !== undefined, {
    message: 'Change the category name or its status'
  });

export const expenseSchema = z.object({
  categoryId: id,
  description: requiredText('Description', 500),
  amountPaisa: positivePaisa,
  expenseDate: dateOnly('Expense date'),
  paymentMethod: z.enum(PAYMENT_METHODS).nullish().transform((value) => value ?? null),
  referenceNumber: optionalText(100),
  notes: optionalText(1000)
});

export const expenseListFiltersSchema = z
  .object({
    q: z.string().trim().max(160).optional(),
    categoryId: z.string().trim().min(1).optional(),
    from: dateOnly('From date').optional(),
    to: dateOnly('To date').optional()
  })
  .optional()
  .default({});

export const equipmentSchema = z.object({
  name: name('Equipment name', 140),
  category: name('Category', 80),
  brand: optionalText(100),
  serialNumber: optionalText(100),
  purchaseDate: optionalDateOnly('Purchase date'),
  purchaseCostPaisa: paisa,
  condition: z.enum(EQUIPMENT_CONDITIONS),
  location: optionalText(120),
  maintenanceIntervalDays: z.number().int().min(1).max(3650).nullish().transform((value) => value ?? null),
  lastMaintenanceDate: optionalDateOnly('Last maintenance date'),
  nextMaintenanceDate: optionalDateOnly('Next maintenance date'),
  notes: optionalText(2000)
});

export const equipmentMaintenanceSchema = z.object({
  equipmentId: id,
  maintenanceDate: dateOnly('Maintenance date'),
  description: requiredText('Description', 500),
  costPaisa: paisa,
  performedBy: optionalText(120),
  nextDueDate: optionalDateOnly('Next due date')
});

export const settingsSchema = z.object({
  gymName: name('Gym name', 120),
  gymAddress: z
    .string()
    .trim()
    .max(400)
    .nullish()
    .transform((value) => value ?? ''),
  gymPhone: z
    .string()
    .trim()
    .max(24)
    .nullish()
    .transform((value) => value ?? '')
    .refine((value) => value === '' || /^[+\d][\d\s\-()]{5,23}$/.test(value), 'Enter a valid phone number'),
  gymEmail: z
    .string()
    .trim()
    .max(180)
    .nullish()
    .transform((value) => value ?? '')
    .refine((value) => value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Enter a valid email address'),
  receiptPrefix: z
    .string()
    .trim()
    .min(1, 'Receipt prefix is required')
    .max(12, 'Keep the receipt prefix short')
    .regex(/^[A-Za-z0-9_-]+$/, 'Use letters, numbers, dashes or underscores only'),
  receiptFooter: z
    .string()
    .trim()
    .max(400)
    .nullish()
    .transform((value) => value ?? ''),
  reminderDays: z.number().int('Use whole days').min(0, 'Cannot be negative').max(365, 'Use 365 days or fewer')
});

export const reportRangeSchema = z
  .object({
    from: dateOnly('From date'),
    to: dateOnly('To date')
  })
  .refine((value) => value.from <= value.to, { message: 'End date must be on or after start date', path: ['to'] });

const roleBaseSchema = z.object({
  name: name('Role name', 80),
  description: optionalText(400),
  permissions: z.array(z.union([z.literal('*'), z.enum(ALL_PERMISSIONS as [string, ...string[]])])).min(1, 'Choose at least one permission')
});

function validateRolePermissions(permissions: string[], context: z.RefinementCtx): void {
  if (permissions.includes('*') && permissions.length > 1) {
    context.addIssue({
      code: 'custom',
      message: 'Full access cannot be combined with individual permissions',
      path: ['permissions']
    });
  }
  if (new Set(permissions).size !== permissions.length) {
    context.addIssue({ code: 'custom', message: 'Permissions must be unique', path: ['permissions'] });
  }
}

export const roleSchema = roleBaseSchema.superRefine((value, context) => {
  validateRolePermissions(value.permissions, context);
});

export const roleUpdateSchema = roleBaseSchema
  .partial()
  .superRefine((value, context) => {
    if (value.permissions) validateRolePermissions(value.permissions, context);
  });

export const userCreateSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(40, 'Username is too long')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dots, dashes or underscores only'),
  fullName: name('Full name', 140),
  roleId: id,
  password: z.string().min(8, 'Password must be at least 8 characters').max(200)
});

export const userUpdateSchema = z.object({
  fullName: name('Full name', 140).optional(),
  roleId: id.optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200).optional()
});

export const auditFiltersSchema = z
  .object({
    q: z.string().trim().max(160).optional(),
    limit: z.number().int().min(1).max(1000).optional()
  })
  .optional()
  .default({});

export const exportCsvSchema = z.object({
  defaultName: z.string().trim().min(1).max(120),
  content: z.string().max(20_000_000)
});
