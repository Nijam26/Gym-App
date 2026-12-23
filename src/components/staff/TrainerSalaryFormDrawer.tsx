import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { HandCoins } from 'lucide-react';
import { formatMoney, parseTakaToPaisa, paisaToTakaInput } from '@shared/money';
import { monthKeyFromDateOnly, todayISO } from '@shared/dates';
import type { TrainerSalaryPaymentInput, TrainerView } from '@shared/types';
import { api, errorMessage } from '../../lib/api';
import { localDateTimeInput } from '../../lib/format';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { FormError, FormGrid, FormSection, SelectField, TextField, TextareaField } from '../ui/Form';

const trainerSalaryFormSchema = z.object({
  trainerId: z.string().min(1, 'Choose a trainer'),
  amount: z.string().trim().refine((value) => {
    const parsed = parseTakaToPaisa(value);
    return parsed !== null && parsed > 0;
  }, 'Enter an amount greater than zero'),
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Choose a salary month'),
  paidAt: z.string().refine((value) => !Number.isNaN(new Date(value).getTime()), 'Enter a valid payment date and time'),
  method: z.enum(['cash', 'card', 'bank', 'mobile']),
  notes: z.string().trim().max(1000, 'Notes are too long')
});

type TrainerSalaryFormValues = z.infer<typeof trainerSalaryFormSchema>;

export function TrainerSalaryFormDrawer({
  open,
  trainer,
  trainerList,
  onClose,
  onSaved
}: {
  open: boolean;
  trainer?: TrainerView | null;
  trainerList: TrainerView[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting }
  } = useForm<TrainerSalaryFormValues>({
    resolver: zodResolver(trainerSalaryFormSchema),
    defaultValues: {
      trainerId: trainer?.id ?? '',
      amount: paisaToTakaInput(trainer?.salaryPaisa ?? 0),
      period: monthKeyFromDateOnly(todayISO()),
      paidAt: localDateTimeInput(),
      method: 'cash',
      notes: ''
    }
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    const active = trainerList.filter((item) => item.status === 'active');
    reset({
      trainerId: trainer?.id ?? active[0]?.id ?? '',
      amount: paisaToTakaInput(trainer?.salaryPaisa ?? active[0]?.salaryPaisa ?? 0),
      period: monthKeyFromDateOnly(todayISO()),
      paidAt: localDateTimeInput(),
      method: 'cash',
      notes: ''
    });
  }, [open, trainer, trainerList, reset]);

  const selectedTrainerId = watch('trainerId');

  async function submit(values: TrainerSalaryFormValues) {
    setServerError(null);
    const amountPaisa = parseTakaToPaisa(values.amount);
    if (amountPaisa === null || amountPaisa <= 0) {
      setServerError('Enter a valid salary amount.');
      return;
    }
    const input: TrainerSalaryPaymentInput = {
      trainerId: values.trainerId,
      amountPaisa,
      period: values.period,
      paidAt: new Date(values.paidAt).toISOString(),
      method: values.method,
      notes: values.notes || null
    };
    try {
      const payment = await api().trainers.paySalary(input);
      toast.success(
        `Salary ${formatMoney(payment.amountPaisa)} recorded for trainer ${payment.trainerName} (${payment.period}).`
      );
      onSaved();
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Pay trainer salary"
      description="Trainer salary payments are recorded as a Trainer Salaries expense automatically and cannot be duplicated for the same month."
      size="md"
    >
      <form className="drawer-form" onSubmit={handleSubmit(submit)} noValidate>
        <div className="drawer-body">
          <FormError message={serverError} />
          <FormSection title="Salary payment">
            <FormGrid>
              <SelectField
                label="Trainer"
                required
                {...register('trainerId', {
                  onChange: (event) => {
                    const match = trainerList.find((item) => item.id === event.target.value);
                    if (match) setValue('amount', paisaToTakaInput(match.salaryPaisa));
                  }
                })}
                error={errors.trainerId?.message}
              >
                {trainerList
                  .filter((item) => item.status === 'active' || item.id === selectedTrainerId)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.fullName} — {item.specialization}
                    </option>
                  ))}
              </SelectField>
              <TextField label="Amount (৳)" required inputMode="decimal" {...register('amount')} error={errors.amount?.message} />
              <TextField label="Salary month" type="month" required {...register('period')} error={errors.period?.message} />
              <TextField label="Paid at" type="datetime-local" required {...register('paidAt')} error={errors.paidAt?.message} />
              <SelectField label="Payment method" {...register('method')} error={errors.method?.message}>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="bank">Bank transfer</option>
                <option value="mobile">Mobile payment</option>
              </SelectField>
            </FormGrid>
            <TextareaField label="Notes" rows={2} placeholder="Optional" {...register('notes')} error={errors.notes?.message} />
          </FormSection>
          <p className="form-note">
            The salary month can only be paid once per trainer. The expense is placed under Trainer Salaries and appears
            in reports automatically.
          </p>
        </div>
        <div className="drawer-actions">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={isSubmitting} icon={<HandCoins size={15} aria-hidden="true" />}>
            Record salary
          </Button>
        </div>
      </form>
    </Drawer>
  );
}
