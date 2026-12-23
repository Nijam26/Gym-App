import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Save, Trash2 } from 'lucide-react';
import { WEEKDAYS } from '@shared/constants';
import { isValidDateOnly } from '@shared/dates';
import { parseTakaToPaisa, paisaToTakaInput } from '@shared/money';
import type { TrainerInput, TrainerView } from '@shared/types';
import { api, errorMessage } from '../../lib/api';
import { localDateInput } from '../../lib/format';
import { useToast } from '../../context/ToastContext';
import { Button, IconButton } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { FormError, FormGrid, FormSection, SelectField, TextField, TextareaField } from '../ui/Form';

const phonePattern = /^[+\d][\d\s\-()]{5,23}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const trainerFormSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter the trainer’s name').max(140, 'Name is too long'),
    phone: z.string().trim().regex(phonePattern, 'Use a valid phone number'),
    email: z.string().trim().max(180).refine((value) => value === '' || emailPattern.test(value), 'Enter a valid email address'),
    specialization: z.string().trim().min(2, 'Enter a specialization').max(160, 'Specialization is too long'),
    salary: z.string().trim().refine((value) => {
      const parsed = parseTakaToPaisa(value);
      return parsed !== null && parsed >= 0;
    }, 'Enter a valid monthly salary'),
    hireDate: z.string().refine((value) => isValidDateOnly(value), 'Enter a valid hire date'),
    status: z.enum(['active', 'inactive']),
    notes: z.string().trim().max(2000, 'Notes are too long'),
    schedules: z
      .array(
        z.object({
          dayOfWeek: z.enum(['0', '1', '2', '3', '4', '5', '6']),
          startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm time'),
          endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm time')
        })
      )
      .max(7, 'Only one schedule per weekday is allowed')
  })
  .superRefine((value, context) => {
    const days = new Set<string>();
    value.schedules.forEach((schedule, index) => {
      if (schedule.endTime <= schedule.startTime) {
        context.addIssue({
          code: 'custom',
          message: 'End time must be after start time',
          path: ['schedules', index, 'endTime']
        });
      }
      if (days.has(schedule.dayOfWeek)) {
        context.addIssue({
          code: 'custom',
          message: 'Only one schedule per weekday is supported',
          path: ['schedules', index, 'dayOfWeek']
        });
      }
      days.add(schedule.dayOfWeek);
    });
  });

type TrainerFormValues = z.infer<typeof trainerFormSchema>;

function defaultsFor(trainer?: TrainerView | null): TrainerFormValues {
  return {
    fullName: trainer?.fullName ?? '',
    phone: trainer?.phone ?? '',
    email: trainer?.email ?? '',
    specialization: trainer?.specialization ?? '',
    salary: paisaToTakaInput(trainer?.salaryPaisa ?? 0),
    hireDate: trainer?.hireDate ?? localDateInput(),
    status: trainer?.status ?? 'active',
    notes: trainer?.notes ?? '',
    schedules:
      trainer?.schedules.map((schedule) => ({
        dayOfWeek: String(schedule.dayOfWeek) as '0' | '1' | '2' | '3' | '4' | '5' | '6',
        startTime: schedule.startTime,
        endTime: schedule.endTime
      })) ?? []
  };
}

export function TrainerFormDrawer({
  open,
  trainer,
  onClose,
  onSaved
}: {
  open: boolean;
  trainer?: TrainerView | null;
  onClose: () => void;
  onSaved: (trainer: TrainerView) => void;
}) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const isEdit = Boolean(trainer);
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting }
  } = useForm<TrainerFormValues>({
    resolver: zodResolver(trainerFormSchema),
    defaultValues: defaultsFor(trainer)
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'schedules' });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    reset(defaultsFor(trainer));
  }, [open, trainer, reset]);

  async function submit(values: TrainerFormValues) {
    setServerError(null);
    const salaryPaisa = parseTakaToPaisa(values.salary);
    if (salaryPaisa === null) {
      setServerError('Enter a valid monthly salary.');
      return;
    }
    const input: TrainerInput = {
      fullName: values.fullName,
      phone: values.phone,
      email: values.email || null,
      specialization: values.specialization,
      salaryPaisa,
      hireDate: values.hireDate,
      status: values.status,
      notes: values.notes || null,
      schedules: values.schedules.map((schedule) => ({
        dayOfWeek: Number(schedule.dayOfWeek),
        startTime: schedule.startTime,
        endTime: schedule.endTime
      }))
    };
    try {
      const saved = trainer ? await api().trainers.update(trainer.id, input) : await api().trainers.create(input);
      toast.success(trainer ? `${saved.fullName} was updated.` : `${saved.fullName} was added to the team.`);
      onSaved(saved);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit trainer' : 'Add trainer'}
      description="Trainer profiles, weekly availability and assigned members."
      size="md"
    >
      <form className="drawer-form" onSubmit={handleSubmit(submit)} noValidate>
        <div className="drawer-body">
          <FormError message={serverError} />
          <FormSection title="Profile">
            <FormGrid>
              <TextField label="Full name" required autoFocus {...register('fullName')} error={errors.fullName?.message} />
              <TextField label="Phone" required inputMode="tel" {...register('phone')} error={errors.phone?.message} />
              <TextField label="Email" type="email" placeholder="Optional" {...register('email')} error={errors.email?.message} />
              <TextField
                label="Specialization"
                required
                placeholder="e.g. Strength training"
                {...register('specialization')}
                error={errors.specialization?.message}
              />
              <TextField label="Monthly salary (৳)" required inputMode="decimal" {...register('salary')} error={errors.salary?.message} />
              <TextField label="Hire date" type="date" required {...register('hireDate')} error={errors.hireDate?.message} />
              <SelectField label="Status" {...register('status')} error={errors.status?.message}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </SelectField>
            </FormGrid>
            <TextareaField label="Notes" rows={2} placeholder="Optional" {...register('notes')} error={errors.notes?.message} />
          </FormSection>
          <FormSection title="Weekly schedule">
            {fields.length === 0 ? (
              <p className="form-note">No schedule set. Add the days and hours this trainer is available.</p>
            ) : null}
            {fields.map((field, index) => (
              <div key={field.id} className="schedule-row">
                <SelectField
                  label="Day"
                  {...register(`schedules.${index}.dayOfWeek`)}
                  error={errors.schedules?.[index]?.dayOfWeek?.message}
                >
                  {WEEKDAYS.map((day) => (
                    <option key={day.value} value={String(day.value)}>
                      {day.label}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  label="From"
                  type="time"
                  {...register(`schedules.${index}.startTime`)}
                  error={errors.schedules?.[index]?.startTime?.message}
                />
                <TextField
                  label="To"
                  type="time"
                  {...register(`schedules.${index}.endTime`)}
                  error={errors.schedules?.[index]?.endTime?.message}
                />
                <IconButton label="Remove schedule" tone="danger" onClick={() => remove(index)} className="schedule-row__remove">
                  <Trash2 size={15} aria-hidden="true" />
                </IconButton>
              </div>
            ))}
            {errors.schedules?.message ? <p className="field__error">{errors.schedules.message}</p> : null}
            <div>
              <Button
                variant="secondary"
                size="sm"
                icon={<Plus size={14} aria-hidden="true" />}
                disabled={fields.length >= 7}
                onClick={() =>
                  append({
                    dayOfWeek: String(
                      WEEKDAYS.find((day) => !fields.some((field) => String(field.dayOfWeek) === String(day.value)))?.value ?? 0
                    ) as '0' | '1' | '2' | '3' | '4' | '5' | '6',
                    startTime: '06:00',
                    endTime: '10:00'
                  })
                }
              >
                Add day
              </Button>
            </div>
          </FormSection>
        </div>
        <div className="drawer-actions">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={isSubmitting} icon={<Save size={15} aria-hidden="true" />}>
            {isEdit ? 'Save changes' : 'Add trainer'}
          </Button>
        </div>
      </form>
    </Drawer>
  );
}
