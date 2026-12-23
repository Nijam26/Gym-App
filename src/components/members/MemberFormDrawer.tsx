import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { UserPlus, Save } from 'lucide-react';
import { isValidDateOnly } from '@shared/dates';
import type { MemberDetail } from '@shared/types';
import { api, errorMessage } from '../../lib/api';
import { localDateInput } from '../../lib/format';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { FormError, FormGrid, FormSection, SelectField, TextField, TextareaField } from '../ui/Form';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^[+\d][\d\s\-()]{5,23}$/;

const memberFormSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the member’s full name').max(140, 'Name is too long'),
  phone: z.string().trim().min(6, 'Enter a phone number').max(24, 'Phone number is too long').regex(phonePattern, 'Use a valid phone number'),
  email: z
    .string()
    .trim()
    .max(180, 'Email is too long')
    .refine((value) => value === '' || emailPattern.test(value), 'Enter a valid email address'),
  gender: z.enum(['', 'male', 'female', 'other']),
  dateOfBirth: z
    .string()
    .refine((value) => value === '' || isValidDateOnly(value), 'Enter a valid date of birth'),
  address: z.string().trim().max(500, 'Address is too long'),
  emergencyContactName: z.string().trim().max(140, 'Name is too long'),
  emergencyContactPhone: z
    .string()
    .trim()
    .refine((value) => value === '' || phonePattern.test(value), 'Use a valid phone number'),
  notes: z.string().trim().max(2000, 'Notes are too long'),
  joinedAt: z.string().refine((value) => isValidDateOnly(value), 'Enter a valid joining date')
});

type MemberFormValues = z.infer<typeof memberFormSchema>;

function defaultsFor(member?: MemberDetail | null): MemberFormValues {
  return {
    fullName: member?.fullName ?? '',
    phone: member?.phone ?? '',
    email: member?.email ?? '',
    gender: member?.gender ?? '',
    dateOfBirth: member?.dateOfBirth ?? '',
    address: member?.address ?? '',
    emergencyContactName: member?.emergencyContactName ?? '',
    emergencyContactPhone: member?.emergencyContactPhone ?? '',
    notes: member?.notes ?? '',
    joinedAt: member?.joinedAt ?? localDateInput()
  };
}

export function MemberFormDrawer({
  open,
  member,
  onClose,
  onSaved
}: {
  open: boolean;
  member?: MemberDetail | null;
  onClose: () => void;
  onSaved: (member: MemberDetail) => void;
}) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const isEdit = Boolean(member);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting }
  } = useForm<MemberFormValues>({
    resolver: zodResolver(memberFormSchema),
    defaultValues: defaultsFor(member)
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    reset(defaultsFor(member));
  }, [open, member, reset]);

  async function submit(values: MemberFormValues) {
    setServerError(null);
    try {
      const input = {
        fullName: values.fullName,
        phone: values.phone,
        email: values.email || null,
        gender: values.gender || null,
        dateOfBirth: values.dateOfBirth || null,
        address: values.address || null,
        emergencyContactName: values.emergencyContactName || null,
        emergencyContactPhone: values.emergencyContactPhone || null,
        notes: values.notes || null
      };
      const saved = member
        ? await api().members.update(member.id, input)
        : await api().members.create({ ...input, joinedAt: values.joinedAt });
      toast.success(member ? `${saved.fullName} was updated.` : `${saved.fullName} was registered as ${saved.memberCode}.`);
      onSaved(saved);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit member' : 'Register member'}
      description={
        isEdit
          ? 'Update contact and emergency details. Membership history is never changed here.'
          : 'Create the member record first. You can add a membership and take payment from their profile.'
      }
    >
      <form className="drawer-form" onSubmit={handleSubmit(submit)} noValidate>
        <div className="drawer-body">
          <FormError message={serverError} />
          <FormSection title="Personal details">
            <FormGrid>
              <TextField
                label="Full name"
                required
                autoFocus
                placeholder="e.g. Ayesha Rahman"
                {...register('fullName')}
                error={errors.fullName?.message}
              />
              <TextField
                label="Phone"
                required
                placeholder="01712 345678"
                inputMode="tel"
                {...register('phone')}
                error={errors.phone?.message}
              />
              <TextField
                label="Email"
                type="email"
                placeholder="Optional"
                {...register('email')}
                error={errors.email?.message}
              />
              <SelectField label="Gender" {...register('gender')} error={errors.gender?.message}>
                <option value="">Not specified</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </SelectField>
              <TextField
                label="Date of birth"
                type="date"
                {...register('dateOfBirth')}
                error={errors.dateOfBirth?.message}
              />
              {!isEdit ? (
                <TextField
                  label="Joined date"
                  type="date"
                  {...register('joinedAt')}
                  error={errors.joinedAt?.message}
                />
              ) : null}
            </FormGrid>
            <div className="form-span-2">
              <TextareaField label="Address" rows={2} {...register('address')} error={errors.address?.message} />
            </div>
          </FormSection>
          <FormSection title="Emergency contact">
            <FormGrid>
              <TextField
                label="Contact name"
                placeholder="Optional"
                {...register('emergencyContactName')}
                error={errors.emergencyContactName?.message}
              />
              <TextField
                label="Contact phone"
                inputMode="tel"
                placeholder="Optional"
                {...register('emergencyContactPhone')}
                error={errors.emergencyContactPhone?.message}
              />
            </FormGrid>
          </FormSection>
          <FormSection title="Notes">
            <TextareaField
              label="Internal notes"
              rows={3}
              placeholder="Injuries, training preferences or anything the team should know."
              {...register('notes')}
              error={errors.notes?.message}
            />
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
            {isEdit ? 'Save changes' : 'Register member'}
          </Button>
        </div>
      </form>
    </Drawer>
  );
}
