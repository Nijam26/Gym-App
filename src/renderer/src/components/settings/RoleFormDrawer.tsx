import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Check, Save, ShieldCheck } from 'lucide-react';
import { ALL_PERMISSIONS, PERMISSION_DEFINITIONS } from '@shared/permissions';
import type { RoleInput, RoleView } from '@shared/types';
import { api, errorMessage } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { FormError, FormSection, TextField, TextareaField } from '../ui/Form';

const roleFormSchema = z.object({
  name: z.string().trim().min(2, 'Enter a role name').max(80, 'Role name is too long'),
  description: z.string().trim().max(400, 'Description is too long'),
  permissions: z.array(z.string()).min(1, 'Choose at least one permission')
});

type RoleFormValues = z.infer<typeof roleFormSchema>;

export function RoleFormDrawer({
  open,
  role,
  onClose,
  onSaved
}: {
  open: boolean;
  role?: RoleView | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const isEdit = Boolean(role);
  const {
    register,
    handleSubmit,
    reset,
    control,
    setValue,
    formState: { errors, isSubmitting }
  } = useForm<RoleFormValues>({
    resolver: zodResolver(roleFormSchema),
    defaultValues: { name: '', description: '', permissions: [] }
  });
  const selected = useWatch({ control, name: 'permissions' }) ?? [];
  const fullAccess = selected.includes('*');

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    reset({
      name: role?.name ?? '',
      description: role?.description ?? '',
      permissions: role?.permissions ?? []
    });
  }, [open, role, reset]);

  function togglePermission(key: string) {
    if (fullAccess) return;
    const next = selected.includes(key) ? selected.filter((item) => item !== key) : [...selected, key];
    setValue('permissions', next, { shouldValidate: true, shouldDirty: true });
  }

  function toggleFullAccess() {
    setValue('permissions', fullAccess ? [] : ['*'], { shouldValidate: true, shouldDirty: true });
  }

  async function submit(values: RoleFormValues) {
    setServerError(null);
    const input: RoleInput = {
      name: values.name,
      description: values.description || null,
      permissions: values.permissions as RoleInput['permissions']
    };
    try {
      const saved = role ? await api().roles.update(role.id, input) : await api().roles.create(input);
      toast.success(role ? `Role ${saved.name} was updated.` : `Role ${saved.name} was created.`);
      onSaved();
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  const groups = Array.from(new Set(PERMISSION_DEFINITIONS.map((item) => item.group)));

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit role — ${role?.name}` : 'New role'}
      description="Choose exactly what this role can see and do. Screen access follows these permissions."
      size="lg"
    >
      <form className="drawer-form" onSubmit={handleSubmit(submit)} noValidate>
        <div className="drawer-body">
          <FormError message={serverError} />
          <FormSection title="Role details">
            <TextField label="Role name" required autoFocus {...register('name')} error={errors.name?.message} />
            <TextareaField label="Description" rows={2} placeholder="Who is this role for?" {...register('description')} error={errors.description?.message} />
          </FormSection>
          <FormSection title="Permissions">
            <button
              type="button"
              className={`permission-full${fullAccess ? ' permission-full--active' : ''}`}
              onClick={toggleFullAccess}
              aria-pressed={fullAccess}
            >
              <span className="permission-full__check">
                {fullAccess ? <Check size={14} aria-hidden="true" /> : <ShieldCheck size={15} aria-hidden="true" />}
              </span>
              <span>
                <strong>Full access</strong>
                <small>Every screen and action, including users, roles, backups and audit logs.</small>
              </span>
            </button>
            {errors.permissions?.message ? <p className="field__error">{errors.permissions.message}</p> : null}
            <div className={`permission-groups${fullAccess ? ' permission-groups--disabled' : ''}`}>
              {groups.map((group) => (
                <div key={group} className="permission-group">
                  <h4>{group}</h4>
                  <div className="permission-group__items">
                    {PERMISSION_DEFINITIONS.filter((item) => item.group === group).map((item) => {
                      const checked = fullAccess || selected.includes(item.key);
                      return (
                        <label key={item.key} className="permission-item">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={fullAccess}
                            onChange={() => togglePermission(item.key)}
                          />
                          <span>{item.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <p className="form-note">
              {fullAccess
                ? `Full access grants all ${ALL_PERMISSIONS.length} permissions.`
                : `${selected.length} of ${ALL_PERMISSIONS.length} permissions selected.`}
            </p>
          </FormSection>
        </div>
        <div className="drawer-actions">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={isSubmitting} icon={<Save size={15} aria-hidden="true" />}>
            {isEdit ? 'Save role' : 'Create role'}
          </Button>
        </div>
      </form>
    </Drawer>
  );
}
