import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Save, UserPlus } from 'lucide-react';
import type { RoleView, UserAccount } from '@shared/types';
import { api, errorMessage } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { CheckboxField, FormError, FormGrid, FormSection, SelectField, TextField } from '../ui/Form';

const baseSchema = z.object({
  username: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || (/^[a-zA-Z0-9._-]{3,40}$/.test(value)),
      'Use 3–40 letters, numbers, dots, dashes or underscores'
    ),
  fullName: z.string().trim().min(2, 'Enter the full name').max(140, 'Name is too long'),
  roleId: z.string().min(1, 'Choose a role'),
  password: z.string().max(200, 'Password is too long'),
  isActive: z.boolean()
});

type UserFormValues = z.infer<typeof baseSchema>;

export function UserFormDrawer({
  open,
  user,
  roles,
  onClose,
  onSaved
}: {
  open: boolean;
  user?: UserAccount | null;
  roles: RoleView[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const isEdit = Boolean(user);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting }
  } = useForm<UserFormValues>({
    resolver: zodResolver(baseSchema),
    defaultValues: { username: '', fullName: '', roleId: '', password: '', isActive: true }
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    reset({
      username: user?.username ?? '',
      fullName: user?.fullName ?? '',
      roleId: user?.roleId ?? roles.find((role) => role.name === 'Receptionist')?.id ?? roles.find((role) => role.name !== 'Owner')?.id ?? '',
      password: '',
      isActive: user?.isActive ?? true
    });
  }, [open, user, roles, reset]);

  async function submit(values: UserFormValues) {
    setServerError(null);
    if (!isEdit && !/^[a-zA-Z0-9._-]{3,40}$/.test(values.username.trim())) {
      setServerError('Enter a username of 3–40 letters, numbers, dots, dashes or underscores.');
      return;
    }
    if (!isEdit && values.password.length < 8) {
      setServerError('The password must be at least 8 characters.');
      return;
    }
    if (isEdit && values.password !== '' && values.password.length < 8) {
      setServerError('The new password must be at least 8 characters, or leave it blank to keep the current one.');
      return;
    }
    try {
      if (user) {
        await api().users.update(user.id, {
          fullName: values.fullName,
          roleId: values.roleId,
          isActive: values.isActive,
          password: values.password || undefined
        });
        toast.success(`${values.fullName}'s account was updated.`);
      } else {
        await api().users.create({
          username: values.username,
          fullName: values.fullName,
          roleId: values.roleId,
          password: values.password
        });
        toast.success(`User account ${values.username} was created.`);
      }
      onSaved();
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit user account' : 'New user account'}
      description="Staff sign in on this computer with their own account, and their role controls what they can access."
      size="md"
    >
      <form className="drawer-form" onSubmit={handleSubmit(submit)} noValidate>
        <div className="drawer-body">
          <FormError message={serverError} />
          <FormSection title="Account">
            <FormGrid>
              <TextField
                label="Username"
                required={!isEdit}
                disabled={isEdit}
                autoComplete="off"
                autoFocus={!isEdit}
                {...register('username')}
                error={errors.username?.message}
                hint={isEdit ? 'The username cannot be changed.' : undefined}
              />
              <TextField
                label="Full name"
                required
                autoFocus={isEdit}
                autoComplete="off"
                {...register('fullName')}
                error={errors.fullName?.message}
              />
              <SelectField label="Role" required {...register('roleId')} error={errors.roleId?.message}>
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </SelectField>
              <TextField
                label={isEdit ? 'New password' : 'Password'}
                type="password"
                required={!isEdit}
                autoComplete="new-password"
                placeholder={isEdit ? 'Leave blank to keep current' : 'At least 8 characters'}
                {...register('password')}
                error={errors.password?.message}
              />
            </FormGrid>
            {isEdit ? (
              <CheckboxField
                label="Account is active"
                hint="Deactivated accounts keep their history but cannot sign in."
                {...register('isActive')}
              />
            ) : null}
          </FormSection>
        </div>
        <div className="drawer-actions">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={isSubmitting}
            icon={isEdit ? <Save size={15} aria-hidden="true" /> : <UserPlus size={15} aria-hidden="true" />}
          >
            {isEdit ? 'Save changes' : 'Create account'}
          </Button>
        </div>
      </form>
    </Drawer>
  );
}
