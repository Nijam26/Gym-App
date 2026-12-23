import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Save } from 'lucide-react';
import { isValidDateOnly } from '@shared/dates';
import { parseTakaToPaisa, paisaToTakaInput } from '@shared/money';
import type { StaffInput, StaffMember } from '@shared/types';
import { api, errorMessage } from '../../lib/api';
import { localDateInput } from '../../lib/format';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { FormError, FormGrid, FormSection, SelectField, TextField, TextareaField } from '../ui/Form';

const phonePattern = /^[+\d][\d\s\-()]{5,23}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const staffFormSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the staff member’s name').max(140, 'Name is too long'),
  position: z.string().trim().min(2, 'Enter a position').max(100, 'Position is too long'),
  phone: z.string().trim().regex(phonePattern, 'Use a valid phone number'),
  email: z.string().trim().max(180).refine((value) => value === '' || emailPattern.test(value), 'Enter a valid email address'),
  salary: z.string().trim().refine((value) => {
    const parsed = parseTakaToPaisa(value);
    return parsed !== null && parsed >= 0;
  }, 'Enter a valid monthly salary'),
  hireDate: z.string().refine((value) => isValidDateOnly(value), 'Enter a valid hire date'),
  status: z.enum(['active', 'inactive']),
  notes: z.string().trim().max(2000, 'Notes are too long')
});

type StaffFormValues = z.infer<typeof staffFormSchema>;

function defaultsFor(staff?: StaffMember | null): StaffFormValues {
  return {
    fullName: staff?.fullName ?? '',
    position: staff?.position ?? '',
    phone: staff?.phone ?? '',
    email: staff?.email ?? '',
    salary: paisaToTakaInput(staff?.salaryPaisa ?? 0),
    hireDate: staff?.hireDate ?? localDateInput(),
    status: staff?.status ?? 'active',
    notes: staff?.notes ?? ''
  };
}

export function StaffFormDrawer({
  open,
  staff,
  onClose,
  onSaved
}: {
  open: boolean;
  staff?: StaffMember | null;
  onClose: () => void;
  onSaved: (staff: StaffMember) => void;
}) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const isEdit = Boolean(staff);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting }
  } = useForm<StaffFormValues>({
    resolver: zodResolver(staffFormSchema),
    defaultValues: defaultsFor(staff)
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    reset(defaultsFor(staff));
  }, [open, staff, reset]);

  async function submit(values: StaffFormValues) {
    setServerError(null);
    const salaryPaisa = parseTakaToPaisa(values.salary);
    if (salaryPaisa === null) {
      setServerError('Enter a valid monthly salary.');
      return;
    }
    const input: StaffInput = {
      fullName: values.fullName,
      position: values.position,
      phone: values.phone,
      email: values.email || null,
      salaryPaisa,
      hireDate: values.hireDate,
      status: values.status,
      notes: values.notes || null
    };
    try {
      const saved = staff ? await api().staff.update(staff.id, input) : await api().staff.create(input);
      toast.success(staff ? `${saved.fullName} was updated.` : `${saved.fullName} was added to staff.`);
      onSaved(saved);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit staff member' : 'Add staff member'}
      description="Non-trainer staff such as reception, cleaning or management."
      size="md"
    >
      <form className="drawer-form" onSubmit={handleSubmit(submit)} noValidate>
        <div className="drawer-body">
          <FormError message={serverError} />
          <FormSection title="Employee details">
            <FormGrid>
              <TextField label="Full name" required autoFocus {...register('fullName')} error={errors.fullName?.message} />
              <TextField label="Position" required placeholder="e.g. Receptionist" {...register('position')} error={errors.position?.message} />
              <TextField label="Phone" required inputMode="tel" {...register('phone')} error={errors.phone?.message} />
              <TextField label="Email" type="email" placeholder="Optional" {...register('email')} error={errors.email?.message} />
              <TextField label="Monthly salary (৳)" required inputMode="decimal" {...register('salary')} error={errors.salary?.message} />
              <TextField label="Hire date" type="date" required {...register('hireDate')} error={errors.hireDate?.message} />
              <SelectField label="Status" {...register('status')} error={errors.status?.message}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </SelectField>
            </FormGrid>
            <TextareaField label="Notes" rows={2} placeholder="Optional" {...register('notes')} error={errors.notes?.message} />
          </FormSection>
        </div>
        <div className="drawer-actions">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={isSubmitting} icon={<Save size={15} aria-hidden="true" />}>
            {isEdit ? 'Save changes' : 'Add staff member'}
          </Button>
        </div>
      </form>
    </Drawer>
  );
}
