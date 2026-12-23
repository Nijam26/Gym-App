import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ArchiveRestore,
  Building2,
  Database,
  History,
  LockKeyhole,
  Pencil,
  Plus,
  Save,
  ShieldCheck,
  Users,
  HardDrive
} from 'lucide-react';
import { hasPermission } from '@shared/permissions';
import { formatDateTime } from '@shared/dates';
import type { AppSettings, AuditLog, DatabaseInfo, RoleView, UserAccount } from '@shared/types';
import { useAsync } from '../hooks/useAsync';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Card, CardHeader, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Card';
import { Button, IconButton } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/Overlay';
import { FormError, FormGrid, FormSection, SearchField, TextField, TextareaField } from '../components/ui/Form';
import { UserFormDrawer } from '../components/settings/UserFormDrawer';
import { RoleFormDrawer } from '../components/settings/RoleFormDrawer';

type SettingsTab = 'gym' | 'users' | 'roles' | 'backup' | 'audit';

const settingsFormSchema = z.object({
  gymName: z.string().trim().min(2, 'Enter the gym name').max(120, 'Gym name is too long'),
  gymAddress: z.string().trim().max(400, 'Address is too long'),
  gymPhone: z
    .string()
    .trim()
    .refine((value) => value === '' || /^[+\d][\d\s\-()]{5,23}$/.test(value), 'Enter a valid phone number'),
  gymEmail: z
    .string()
    .trim()
    .refine((value) => value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Enter a valid email address'),
  receiptPrefix: z
    .string()
    .trim()
    .min(1, 'Receipt prefix is required')
    .max(12, 'Keep the receipt prefix short')
    .regex(/^[A-Za-z0-9_-]+$/, 'Use letters, numbers, dashes or underscores only'),
  receiptFooter: z.string().trim().max(400, 'Receipt footer is too long'),
  reminderDays: z
    .string()
    .trim()
    .refine((value) => /^\d+$/.test(value) && Number(value) >= 0 && Number(value) <= 365, 'Use a number from 0 to 365')
});

type SettingsFormValues = z.infer<typeof settingsFormSchema>;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function GymSettingsForm({ settings, canManage, onSaved }: { settings: AppSettings; canManage: boolean; onSaved: (settings: AppSettings) => void }) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty }
  } = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsFormSchema),
    defaultValues: {
      gymName: settings.gymName,
      gymAddress: settings.gymAddress,
      gymPhone: settings.gymPhone,
      gymEmail: settings.gymEmail,
      receiptPrefix: settings.receiptPrefix,
      receiptFooter: settings.receiptFooter,
      reminderDays: String(settings.reminderDays)
    }
  });

  useEffect(() => {
    reset({
      gymName: settings.gymName,
      gymAddress: settings.gymAddress,
      gymPhone: settings.gymPhone,
      gymEmail: settings.gymEmail,
      receiptPrefix: settings.receiptPrefix,
      receiptFooter: settings.receiptFooter,
      reminderDays: String(settings.reminderDays)
    });
  }, [settings, reset]);

  async function submit(values: SettingsFormValues) {
    setServerError(null);
    try {
      const saved = await api().settings.update({
        gymName: values.gymName,
        gymAddress: values.gymAddress,
        gymPhone: values.gymPhone,
        gymEmail: values.gymEmail,
        receiptPrefix: values.receiptPrefix,
        receiptFooter: values.receiptFooter,
        reminderDays: Number(values.reminderDays)
      });
      toast.success('Gym settings were saved.');
      onSaved(saved);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <form className="settings-form" onSubmit={handleSubmit(submit)} noValidate>
      <Card>
        <CardHeader title="Gym information" description="Shown at the top of printed receipts and used across the app." />
        <div className="settings-card-body">
          <FormError message={serverError} />
          <FormGrid>
            <TextField label="Gym name" required disabled={!canManage} {...register('gymName')} error={errors.gymName?.message} />
            <TextField label="Phone" disabled={!canManage} placeholder="Optional" {...register('gymPhone')} error={errors.gymPhone?.message} />
            <TextField label="Email" type="email" disabled={!canManage} placeholder="Optional" {...register('gymEmail')} error={errors.gymEmail?.message} />
            <TextField label="Receipt prefix" required disabled={!canManage} hint="Used for receipt numbers, e.g. GYM-20261221-0001." {...register('receiptPrefix')} error={errors.receiptPrefix?.message} />
          </FormGrid>
          <TextareaField label="Address" rows={2} disabled={!canManage} placeholder="Optional" {...register('gymAddress')} error={errors.gymAddress?.message} />
        </div>
      </Card>
      <Card>
        <CardHeader title="Receipts and reminders" description="How receipts look and when memberships are flagged as expiring soon." />
        <div className="settings-card-body">
          <TextareaField
            label="Receipt footer message"
            rows={2}
            disabled={!canManage}
            placeholder="e.g. Thank you for training with us."
            {...register('receiptFooter')}
            error={errors.receiptFooter?.message}
          />
          <TextField
            label="Expiry reminder window (days)"
            disabled={!canManage}
            inputMode="numeric"
            hint="Memberships ending within this many days appear in Upcoming expiries on the dashboard and reports."
            {...register('reminderDays')}
            error={errors.reminderDays?.message}
          />
        </div>
      </Card>
      {canManage ? (
        <div className="settings-actions">
          <Button type="submit" variant="primary" loading={isSubmitting} disabled={!isDirty} icon={<Save size={15} aria-hidden="true" />}>
            Save settings
          </Button>
        </div>
      ) : (
        <p className="form-note">You can view these settings but need the “Edit gym and receipt settings” permission to change them.</p>
      )}
    </form>
  );
}

function UsersTab({ canManageRoles }: { canManageRoles: boolean }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<UserAccount | null>(null);
  const users = useAsync<UserAccount[]>(() => api().users.list(), []);
  const roles = useAsync<RoleView[]>(() => api().roles.list(), []);
  const roleList = roles.data ?? [];

  return (
    <>
      <Card className="table-card">
        <CardHeader
          title="User accounts"
          description={
            canManageRoles
              ? 'People who can sign in on this computer. Each account has a role that determines what they can access.'
              : 'People who can sign in on this computer.'
          }
          action={
            <Button
              variant="primary"
              size="sm"
              icon={<Plus size={14} aria-hidden="true" />}
              onClick={() => {
                setEditing(null);
                setDrawerOpen(true);
              }}
            >
              New user
            </Button>
          }
        />
        {users.loading && !users.data ? (
          <LoadingState label="Loading users…" />
        ) : users.error && !users.data ? (
          <ErrorState message={users.error} onRetry={users.reload} />
        ) : (users.data ?? []).length === 0 ? (
          <EmptyState icon={<Users size={21} aria-hidden="true" />} title="No users" description="Create a user account to give someone access." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last sign-in</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {(users.data ?? []).map((user) => (
                  <tr key={user.id}>
                    <td>
                      <span className="cell-primary">{user.fullName}</span>
                      <span className="cell-sub">@{user.username}</span>
                    </td>
                    <td>{user.roleName}</td>
                    <td>
                      <StatusBadge tone={user.isActive ? 'success' : 'neutral'}>
                        {user.isActive ? 'Active' : 'Inactive'}
                      </StatusBadge>
                    </td>
                    <td>{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : <span className="cell-muted">Never</span>}</td>
                    <td className="table-cell-action">
                      <IconButton
                        label={`Edit ${user.fullName}`}
                        onClick={() => {
                          setEditing(user);
                          setDrawerOpen(true);
                        }}
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </IconButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <UserFormDrawer
        open={drawerOpen}
        user={editing}
        roles={roleList}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => {
          setDrawerOpen(false);
          users.reload();
        }}
      />
    </>
  );
}

function RolesTab() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<RoleView | null>(null);
  const roles = useAsync<RoleView[]>(() => api().roles.list(), []);

  return (
    <>
      <Card className="table-card">
        <CardHeader
          title="Roles and permissions"
          description="Roles decide which screens a user can open and which buttons they can use. The Owner role always has full access."
          action={
            <Button
              variant="primary"
              size="sm"
              icon={<Plus size={14} aria-hidden="true" />}
              onClick={() => {
                setEditing(null);
                setDrawerOpen(true);
              }}
            >
              New role
            </Button>
          }
        />
        {roles.loading && !roles.data ? (
          <LoadingState label="Loading roles…" />
        ) : roles.error && !roles.data ? (
          <ErrorState message={roles.error} onRetry={roles.reload} />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Role</th>
                  <th>Description</th>
                  <th className="num">Members</th>
                  <th>Access</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {(roles.data ?? []).map((role) => {
                  const owner = role.name.toLowerCase() === 'owner';
                  return (
                    <tr key={role.id}>
                      <td>
                        <span className="cell-primary">{role.name}</span>
                        {role.isSystem ? <span className="cell-sub">System role</span> : null}
                      </td>
                      <td>{role.description ?? <span className="cell-muted">—</span>}</td>
                      <td className="num">{role.userCount}</td>
                      <td>
                        {role.permissions.includes('*') ? (
                          <StatusBadge tone="accent">Full access</StatusBadge>
                        ) : (
                          <StatusBadge tone="neutral" dot={false}>
                            {role.permissions.length} permissions
                          </StatusBadge>
                        )}
                      </td>
                      <td className="table-cell-action">
                        {owner ? (
                          <span className="cell-muted" title="The Owner role is protected">
                            <LockKeyhole size={14} aria-hidden="true" />
                          </span>
                        ) : (
                          <IconButton
                            label={`Edit ${role.name}`}
                            onClick={() => {
                              setEditing(role);
                              setDrawerOpen(true);
                            }}
                          >
                            <Pencil size={14} aria-hidden="true" />
                          </IconButton>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <RoleFormDrawer
        open={drawerOpen}
        role={editing}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => {
          setDrawerOpen(false);
          roles.reload();
        }}
      />
    </>
  );
}

function BackupTab({ canBackup, canRestore }: { canBackup: boolean; canRestore: boolean }) {
  const toast = useToast();
  const info = useAsync<DatabaseInfo>(() => api().settings.databaseInfo(), []);
  const [backingUp, setBackingUp] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  async function createBackup() {
    setBackingUp(true);
    try {
      const response = await api().settings.backup();
      if (!response.canceled && response.result) {
        toast.success(`Backup created: ${response.result.path}`);
        info.reload();
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBackingUp(false);
    }
  }

  async function restoreBackup() {
    setRestoreOpen(false);
    setRestoreError(null);
    setRestoring(true);
    try {
      const response = await api().settings.restore();
      if (!response.canceled && response.result) {
        toast.success('Backup restored. GYMFlow will reload and ask you to sign in again.');
        window.setTimeout(() => window.location.reload(), 900);
      }
    } catch (error) {
      setRestoreError(errorMessage(error));
    } finally {
      setRestoring(false);
    }
  }

  return (
    <>
      <div className="settings-grid">
        <Card>
          <CardHeader title="Create a backup" description="Saves a complete copy of the gym database, including members, payments, attendance and settings." />
          <div className="settings-card-body">
            <div className="backup-info">
              <div>
                <span>Database file</span>
                <strong>{info.data?.path ?? '—'}</strong>
              </div>
              <div>
                <span>Current size</span>
                <strong>{info.data ? formatBytes(info.data.sizeBytes) : '—'}</strong>
              </div>
              <div>
                <span>Default backup folder</span>
                <strong>{info.data?.backupDirectory ?? '—'}</strong>
              </div>
            </div>
            {canBackup ? (
              <Button
                variant="primary"
                loading={backingUp}
                icon={<Database size={15} aria-hidden="true" />}
                onClick={createBackup}
              >
                Create backup…
              </Button>
            ) : (
              <p className="form-note">Your role does not include the “Create database backups” permission.</p>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Restore from a backup" description="Replaces the current database with a backup file. A safety copy is made first." />
          <div className="settings-card-body">
            <div className="inline-alert inline-alert--warning">
              <ArchiveRestore size={16} aria-hidden="true" />
              <div>
                <strong>Restoring replaces all current data</strong>
                <p>
                  A copy of the current database is saved in the backup folder before restoring. Everyone will need to
                  sign in again afterwards.
                </p>
              </div>
            </div>
            {restoreError ? <FormError message={restoreError} /> : null}
            {canRestore ? (
              <Button
                variant="secondary"
                loading={restoring}
                icon={<ArchiveRestore size={15} aria-hidden="true" />}
                onClick={() => setRestoreOpen(true)}
              >
                Restore from backup…
              </Button>
            ) : (
              <p className="form-note">Your role does not include the “Restore database backups” permission.</p>
            )}
          </div>
        </Card>
      </div>
      <ConfirmDialog
        open={restoreOpen}
        title="Restore this gym's database?"
        description="All current members, payments, attendance and settings will be replaced by the selected backup file. A safety copy of the current database is created first. This cannot be undone from inside the app."
        confirmLabel="Choose backup and restore"
        loading={restoring}
        onCancel={() => setRestoreOpen(false)}
        onConfirm={restoreBackup}
      />
    </>
  );
}

function AuditTab() {
  const [query, setQuery] = useState('');
  const debounced = useDebouncedValue(query, 250);
  const { data, loading, error, reload } = useAsync<AuditLog[]>(
    () => api().audit.list({ q: debounced || undefined, limit: 250 }),
    [debounced]
  );
  const rows = data ?? [];

  return (
    <Card className="table-card">
      <CardHeader title="Audit log" description="Important actions recorded on this computer: sign-ins, sales, payments, member changes and admin actions." />
      <div className="toolbar">
        <SearchField value={query} onChange={setQuery} placeholder="Search by action, summary or user" ariaLabel="Search audit log" />
      </div>
      {loading && !data ? (
        <LoadingState label="Loading audit log…" />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : rows.length === 0 ? (
        <EmptyState icon={<History size={21} aria-hidden="true" />} title="No matching entries" description="Actions taken in GYMFlow will be recorded here." />
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>User</th>
                  <th>Action</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((entry) => (
                  <tr key={entry.id}>
                    <td className="table-cell-nowrap">{formatDateTime(entry.createdAt)}</td>
                    <td>{entry.userName ?? <span className="cell-muted">System</span>}</td>
                    <td>
                      <StatusBadge tone="neutral" dot={false}>
                        {entry.action}
                      </StatusBadge>
                    </td>
                    <td>{entry.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <span>Showing the latest {rows.length} entries · Newest first</span>
          </div>
        </>
      )}
    </Card>
  );
}

export function SettingsPage() {
  const { user } = useAuth();
  const canManageSettings = hasPermission(user.permissions, 'settings.manage');
  const canViewSettings = hasPermission(user.permissions, 'settings.view') || canManageSettings;
  const canManageUsers = hasPermission(user.permissions, 'users.manage');
  const canManageRoles = hasPermission(user.permissions, 'roles.manage');
  const canBackup = hasPermission(user.permissions, 'backup.manage');
  const canRestore = hasPermission(user.permissions, 'restore.manage');
  const canViewAudit = hasPermission(user.permissions, 'audit.view');
  const canSeeBackup = canBackup || canRestore;

  const tabs: Array<{ key: SettingsTab; label: string; icon: typeof Building2 }> = [];
  if (canViewSettings) tabs.push({ key: 'gym', label: 'Gym & receipts', icon: Building2 });
  if (canManageUsers) tabs.push({ key: 'users', label: 'Users', icon: Users });
  if (canManageRoles) tabs.push({ key: 'roles', label: 'Roles & permissions', icon: ShieldCheck });
  if (canSeeBackup) tabs.push({ key: 'backup', label: 'Backup & restore', icon: HardDrive });
  if (canViewAudit) tabs.push({ key: 'audit', label: 'Audit log', icon: History });

  const [tab, setTab] = useState<SettingsTab>(tabs[0]?.key ?? 'gym');
  const settings = useAsync<AppSettings>(() => api().settings.get(), []);

  useEffect(() => {
    if (!tabs.some((item) => item.key === tab) && tabs[0]) setTab(tabs[0].key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs.length]);

  return (
    <>
      <PageHeader
        eyebrow="System"
        title="Settings & administration"
        description="Gym details, receipt numbering, user accounts, permissions, backups and the audit history."
      />
      <div className="tabs tabs--settings" role="tablist" aria-label="Settings sections">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              className={`tab${tab === item.key ? ' tab--active' : ''}`}
              onClick={() => setTab(item.key)}
            >
              <Icon size={14} aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tabs.length === 0 ? (
        <Card>
          <EmptyState
            icon={<LockKeyhole size={21} aria-hidden="true" />}
            title="No administration access"
            description="Your role does not include any settings or administration permissions."
          />
        </Card>
      ) : tab === 'gym' ? (
        settings.loading && !settings.data ? (
          <Card>
            <LoadingState label="Loading gym settings…" />
          </Card>
        ) : settings.error && !settings.data ? (
          <Card>
            <ErrorState message={settings.error} onRetry={settings.reload} />
          </Card>
        ) : settings.data ? (
          <GymSettingsForm settings={settings.data} canManage={canManageSettings} onSaved={settings.setData} />
        ) : null
      ) : tab === 'users' ? (
        <UsersTab canManageRoles={canManageRoles} />
      ) : tab === 'roles' ? (
        <RolesTab />
      ) : tab === 'backup' ? (
        <BackupTab canBackup={canBackup} canRestore={canRestore} />
      ) : tab === 'audit' ? (
        <AuditTab />
      ) : null}
    </>
  );
}
