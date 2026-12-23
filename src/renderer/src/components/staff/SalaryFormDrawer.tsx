import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { HandCoins } from 'lucide-react';
import { formatMoney, parseTakaToPaisa, paisaToTakaInput } from '@shared/money';
import { monthKeyFromDateOnly, todayISO } from '@shared/dates';
import type { SalaryPaymentInput, StaffMember } from '@shared/types';
import { api, errorMessage } from '../../lib/api';
import { localDateTimeInput } from '../../lib/format';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { FormError, FormGrid, FormSection, SelectField, TextField, TextareaField } from '../ui/Form';

const salaryFormSchema = z.object({
  staffId: z.string().min(1, 'Choose a staff member'),
  amount: z.string().trim().refine((value) => {
    const parsed = parseTakaToPaisa(value);
    return parsed !== null && parsed > 0;
  }, 'Enter an amount greater than zero'),
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Choose a salary month'),
  paidAt: z.string().refine((value) => !Number.isNaN(new Date(value).getTime()), 'Enter a valid payment date and time'),
  method: z.enum(['cash', 'card', 'bank', 'mobile']),
  notes: z.string().trim().max(1000, 'Notes are too long')
});

type SalaryFormValues = z.infer<typeof salaryFormSchema>;

export function SalaryFormDrawer({
  open,
  staff,
  staffList,
  onClose,
  onSaved
}: {
  open: boolean;
  staff?: StaffMember | null;
  staffList: StaffMember[];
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
  } = useForm<SalaryFormValues>({
    resolver: zodResolver(salaryFormSchema),
    defaultValues: {
      staffId: staff?.id ?? '',
      amount: paisaToTakaInput(staff?.salaryPaisa ?? 0),
      period: monthKeyFromDateOnly(todayISO()),
      paidAt: localDateTimeInput(),
      method: 'cash',
      notes: ''
    }
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    const active = staffList.filter((item) => item.status === 'active');
    reset({
      staffId: staff?.id ?? active[0]?.id ?? '',
      amount: paisaToTakaInput(staff?.salaryPaisa ?? active[0]?.salaryPaisa ?? 0),
      period: monthKeyFromDateOnly(todayISO()),
      paidAt: localDateTimeInput(),
      method: 'cash',
      notes: ''
    });
  }, [open, staff, staffList, reset]);

  const selectedStaffId = watch('staffId');

  async function submit(values: SalaryFormValues) {
    setServerError(null);
    const amountPaisa = parseTakaToPaisa(values.amount);
    if (amountPaisa === null || amountPaisa <= 0) {
      setServerError('Enter a valid salary amount.');
      return;
    }
    const input: SalaryPaymentInput = {
      staffId: values.staffId,
      amountPaisa,
      period: values.period,
      paidAt: new Date(values.paidAt).toISOString(),
      method: values.method,
      notes: values.notes || null
    };
    try {
      const payment = await api().staff.paySalary(input);
      toast.success(`Salary ${formatMoney(payment.amountPaisa)} recorded for ${payment.staffName} (${payment.period}).`);
      onSaved();
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Pay salary"
      description="Salary payments are recorded as staff expenses automatically and cannot be duplicated for the same month."
      size="md"
    >
      <form className="drawer-form" onSubmit={handleSubmit(submit)} noValidate>
        <div className="drawer-body">
          <FormError message={serverError} />
          <FormSection title="Salary payment">
            <FormGrid>
              <SelectField
                label="Staff member"
                required
                {...register('staffId', {
                  onChange: (event) => {
                    const match = staffList.find((item) => item.id === event.target.value);
                    if (match) setValue('amount', paisaToTakaInput(match.salaryPaisa));
                  }
                })}
                error={errors.staffId?.message}
              >
                {staffList
                  .filter((item) => item.status === 'active' || item.id === selectedStaffId)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.fullName} — {item.position}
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
            The salary month can only be paid once per staff member. The expense is placed under Staff Salaries and
            appears in reports automatically.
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
