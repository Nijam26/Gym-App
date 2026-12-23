import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Layers3, Save } from 'lucide-react';
import { formatMoney, parseTakaToPaisa, paisaToTakaInput } from '@shared/money';
import type { MembershipPlan } from '@shared/types';
import { api, errorMessage } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { CheckboxField, FormError, FormGrid, FormSection, TextareaField, TextField } from '../ui/Form';

const amountText = z.string().trim().refine((value) => {
  const parsed = parseTakaToPaisa(value);
  return parsed !== null && parsed >= 0;
}, 'Enter a valid amount');

const planFormSchema = z.object({
  name: z.string().trim().min(2, 'Enter a plan name').max(100, 'Plan name is too long'),
  description: z.string().trim().max(500, 'Description is too long'),
  durationDays: z
    .string()
    .trim()
    .refine((value) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 3650, 'Enter a duration between 1 and 3650 days'),
  price: amountText,
  registrationFee: amountText,
  isActive: z.boolean()
});

type PlanFormValues = z.infer<typeof planFormSchema>;

const DURATION_PRESETS = [
  { days: 30, label: 'Monthly' },
  { days: 90, label: '3 months' },
  { days: 180, label: '6 months' },
  { days: 365, label: 'Annual' }
];

function defaultsFor(plan?: MembershipPlan | null): PlanFormValues {
  return {
    name: plan?.name ?? '',
    description: plan?.description ?? '',
    durationDays: String(plan?.durationDays ?? 30),
    price: paisaToTakaInput(plan?.pricePaisa ?? 0),
    registrationFee: paisaToTakaInput(plan?.registrationFeePaisa ?? 0),
    isActive: plan?.isActive ?? true
  };
}

export function PlanFormDrawer({
  open,
  plan,
  onClose,
  onSaved
}: {
  open: boolean;
  plan?: MembershipPlan | null;
  onClose: () => void;
  onSaved: (plan: MembershipPlan) => void;
}) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const isEdit = Boolean(plan);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting }
  } = useForm<PlanFormValues>({
    resolver: zodResolver(planFormSchema),
    defaultValues: defaultsFor(plan)
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    reset(defaultsFor(plan));
  }, [open, plan, reset]);

  const durationValue = Number(watch('durationDays'));
  const pricePaisa = parseTakaToPaisa(watch('price')) ?? 0;
  const feePaisa = parseTakaToPaisa(watch('registrationFee')) ?? 0;
  const activeSubscriptions = plan?.activeSubscriptions ?? 0;

  async function submit(values: PlanFormValues) {
    setServerError(null);
    const pricePaisa = parseTakaToPaisa(values.price);
    const feePaisa = parseTakaToPaisa(values.registrationFee);
    if (pricePaisa === null || feePaisa === null) {
      setServerError('Check the price and registration fee.');
      return;
    }
    const input = {
      name: values.name,
      description: values.description || null,
      durationDays: Number(values.durationDays),
      pricePaisa,
      registrationFeePaisa: feePaisa,
      isActive: values.isActive
    };
    try {
      const saved = plan ? await api().plans.update(plan.id, input) : await api().plans.create(input);
      toast.success(plan ? `${saved.name} plan was updated.` : `${saved.name} plan was created.`);
      onSaved(saved);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit membership plan' : 'New membership plan'}
      description={
        isEdit
          ? 'Price changes apply to new memberships only. Existing memberships keep their original price.'
          : 'Define the duration and pricing that receptionists can sell.'
      }
      size="md"
    >
      <form className="drawer-form" onSubmit={handleSubmit(submit)} noValidate>
        <div className="drawer-body">
          <FormError message={serverError} />
          <FormSection title="Plan">
            <FormGrid>
              <TextField label="Plan name" required autoFocus placeholder="e.g. Monthly" {...register('name')} error={errors.name?.message} />
              <div className="field">
                <span className="field__label">Quick duration</span>
                <div className="preset-row">
                  {DURATION_PRESETS.map((preset) => (
                    <button
                      key={preset.days}
                      type="button"
                      className={`preset-chip${durationValue === preset.days ? ' preset-chip--active' : ''}`}
                      onClick={() => setValue('durationDays', String(preset.days), { shouldValidate: true })}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
              <TextField
                label="Duration (days)"
                required
                inputMode="numeric"
                {...register('durationDays')}
                error={errors.durationDays?.message}
                hint="A 30-day membership started on 1 January ends on 30 January."
              />
            </FormGrid>
            <TextareaField
              label="Description"
              rows={2}
              placeholder="Optional — what this plan includes."
              {...register('description')}
              error={errors.description?.message}
            />
          </FormSection>
          <FormSection title="Pricing">
            <FormGrid>
              <TextField
                label="Plan price (৳)"
                required
                inputMode="decimal"
                {...register('price')}
                error={errors.price?.message}
              />
              <TextField
                label="Registration fee (৳)"
                required
                inputMode="decimal"
                {...register('registrationFee')}
                error={errors.registrationFee?.message}
              />
            </FormGrid>
            <p className="form-note">
              <Layers3 size={14} aria-hidden="true" />
              Total payable at sale: {formatMoney(pricePaisa + feePaisa)} before any discount.
            </p>
            <CheckboxField
              label="Available for new memberships"
              hint="Inactive plans stay on existing memberships but cannot be sold."
              {...register('isActive')}
            />
            {isEdit && activeSubscriptions > 0 ? (
              <p className="form-note">
                {activeSubscriptions} {activeSubscriptions === 1 ? 'member is' : 'members are'} currently active on this
                plan. Their recorded price will not change.
              </p>
            ) : null}
          </FormSection>
        </div>
        <div className="drawer-actions">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={isSubmitting} icon={<Save size={15} aria-hidden="true" />}>
            {isEdit ? 'Save changes' : 'Create plan'}
          </Button>
        </div>
      </form>
    </Drawer>
  );
}
