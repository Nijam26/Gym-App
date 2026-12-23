export const PERMISSION_DEFINITIONS = [
  { key: 'dashboard.view', group: 'Overview', label: 'View dashboard' },
  { key: 'members.view', group: 'Members', label: 'View members' },
  { key: 'members.manage', group: 'Members', label: 'Add and edit members' },
  { key: 'plans.view', group: 'Membership plans', label: 'View plans' },
  { key: 'plans.manage', group: 'Membership plans', label: 'Manage plans' },
  { key: 'subscriptions.view', group: 'Memberships', label: 'View memberships' },
  { key: 'subscriptions.manage', group: 'Memberships', label: 'Create, renew and change memberships' },
  { key: 'attendance.view', group: 'Attendance', label: 'View attendance' },
  { key: 'attendance.manage', group: 'Attendance', label: 'Check members in and out' },
  { key: 'payments.view', group: 'Payments', label: 'View payments' },
  { key: 'payments.manage', group: 'Payments', label: 'Record payments' },
  { key: 'trainers.view', group: 'Trainers', label: 'View trainers' },
  { key: 'trainers.manage', group: 'Trainers', label: 'Manage trainers and assignments' },
  { key: 'staff.view', group: 'Staff', label: 'View staff' },
  { key: 'staff.manage', group: 'Staff', label: 'Manage staff and salaries' },
  { key: 'expenses.view', group: 'Expenses', label: 'View expenses' },
  { key: 'expenses.manage', group: 'Expenses', label: 'Manage expenses and categories' },
  { key: 'equipment.view', group: 'Equipment', label: 'View equipment' },
  { key: 'equipment.manage', group: 'Equipment', label: 'Manage equipment and maintenance' },
  { key: 'reports.view', group: 'Reports', label: 'View business reports' },
  { key: 'settings.view', group: 'Administration', label: 'View settings' },
  { key: 'settings.manage', group: 'Administration', label: 'Edit gym and receipt settings' },
  { key: 'users.manage', group: 'Administration', label: 'Manage user accounts' },
  { key: 'roles.manage', group: 'Administration', label: 'Manage roles and permissions' },
  { key: 'audit.view', group: 'Administration', label: 'View audit logs' },
  { key: 'backup.manage', group: 'Administration', label: 'Create database backups' },
  { key: 'restore.manage', group: 'Administration', label: 'Restore database backups' }
] as const;

export type Permission = (typeof PERMISSION_DEFINITIONS)[number]['key'];
export type RolePermission = Permission | '*';

export const ALL_PERMISSIONS: Permission[] = PERMISSION_DEFINITIONS.map((item) => item.key);

export function hasPermission(permissions: readonly string[], permission: Permission): boolean {
  return permissions.includes('*') || permissions.includes(permission);
}

export function hasAnyPermission(permissions: readonly string[], required: readonly Permission[]): boolean {
  return permissions.includes('*') || required.some((permission) => permissions.includes(permission));
}

export interface RoleSeed {
  name: string;
  description: string;
  permissions: RolePermission[];
}

const managerPermissions: RolePermission[] = [
  'dashboard.view',
  'members.view',
  'members.manage',
  'plans.view',
  'plans.manage',
  'subscriptions.view',
  'subscriptions.manage',
  'attendance.view',
  'attendance.manage',
  'payments.view',
  'payments.manage',
  'trainers.view',
  'trainers.manage',
  'staff.view',
  'staff.manage',
  'expenses.view',
  'expenses.manage',
  'equipment.view',
  'equipment.manage',
  'reports.view',
  'settings.view',
  'settings.manage',
  'audit.view'
];

const receptionistPermissions: RolePermission[] = [
  'dashboard.view',
  'members.view',
  'members.manage',
  'plans.view',
  'subscriptions.view',
  'subscriptions.manage',
  'attendance.view',
  'attendance.manage',
  'payments.view',
  'payments.manage'
];

const accountantPermissions: RolePermission[] = [
  'dashboard.view',
  'members.view',
  'plans.view',
  'subscriptions.view',
  'payments.view',
  'payments.manage',
  'expenses.view',
  'expenses.manage',
  'reports.view',
  'audit.view'
];

export const DEFAULT_ROLES: RoleSeed[] = [
  {
    name: 'Owner',
    description: 'Full access to every feature, including users, backups and permissions.',
    permissions: ['*']
  },
  {
    name: 'Manager',
    description: 'Runs daily operations, staff, finance and reporting. Cannot manage users or backups.',
    permissions: managerPermissions
  },
  {
    name: 'Receptionist',
    description: 'Handles members, memberships, attendance and payment collection at the front desk.',
    permissions: receptionistPermissions
  },
  {
    name: 'Accountant',
    description: 'Records payments and expenses and reviews financial reports.',
    permissions: accountantPermissions
  }
];

export function normalizePermissions(permissions: readonly string[]): RolePermission[] {
  if (permissions.includes('*')) return ['*'];
  const allowed = new Set(ALL_PERMISSIONS);
  return Array.from(
    new Set(permissions.filter((permission): permission is Permission => allowed.has(permission as Permission)))
  );
}
