import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CalendarPlus, RefreshCw } from 'lucide-react';
import { formatDate, isValidDateOnly, todayISO } from '@shared/dates';
import { calculateTotalPayable, getRenewalStartDate } from '@shared/membership';
import { formatMoney, parseTakaToPaisa, paisaToTakaInput } from '@shared/money';
import type { MembershipPlan, SubscriptionView } from '@shared/types';
import { api, errorMessage } from '../../lib/api';
import { localDateTimeInput, durationLabel } from '../../lib/format';
import { useToast } from '../../context/ToastContext';
import { Button, ButtonLink } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { FormError, FormGrid, FormSection, SelectField, TextField, TextareaField } from '../ui/Form';
import { EmptyState } from '../ui/Card';

const moneyText = (allowEmpty: boolean) =>
  z.string().trim().refine((value) => {
    if (allowEmpty && value === '') return true;
    const parsed = parseTakaToPaisa(value);
    return parsed !== null && parsed >= 0;
  }, allowEmpty ? 'Enter a valid amount or leave blank' : 'Enter a valid amount');

const membershipFormSchema = z.object({
  planId: z.string().min(1, 'Choose a membership plan'),
  startDate: z.string().refine((value) => isValidDateOnly(value), 'Enter a valid start date'),
  registrationFee: moneyText(false),
  discount: moneyText(false),
  initialPayment: moneyText(true),
  method: z.enum(['cash', 'card', 'bank', 'mobile']),
  referenceNumber: z.string().trim().max(100, 'Reference is too long'),
  notes: z.string().trim().max(1000, 'Notes are too long')
});

type MembershipFormValues = z.infer<typeof membershipFormSchema>;

export function MembershipFormDrawer({
  open,
  memberId,
  memberName,
  currentSubscription,
  preferredPlanId,
  onClose,
  onSaved
}: {
  open: boolean;
  memberId: string;
  memberName: string;
  currentSubscription?: SubscriptionView | null;
  preferredPlanId?: string | null;
  onClose: () => void;
  onSaved: (subscription: SubscriptionView) => void;
}) {
  const toast = useToast();
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [plansLoading, setPlansLoading] = useState(false);
  const [plansError, setPlansError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const idempotencyKey = useRef(crypto.randomUUID());
  const isRenewal = Boolean(
    currentSubscription && (currentSubscription.status === 'active' || currentSubscription.status === 'upcoming')
  );
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    setError,
    formState: { errors, isSubmitting }
  } = useForm<MembershipFormValues>({
    resolver: zodResolver(membershipFormSchema),
    defaultValues: {
      planId: '',
      startDate: todayISO(),
      registrationFee: '0',
      discount: '0',
      initialPayment: '',
      method: 'cash',
      referenceNumber: '',
      notes: ''
    }
  });

  useEffect(() => {
    if (!open) return;
    let active = true;
    setPlansLoading(true);
    setPlansError(null);
    setServerError(null);
    setPlans([]);
    idempotencyKey.current = crypto.randomUUID();
    api()
      .plans.list()
      .then((allPlans) => {
        if (!active) return;
        const activePlans = allPlans.filter((plan) => plan.isActive);
        setPlans(activePlans);
        setPlansLoading(false);
        const preferred =
          activePlans.find((plan) => plan.id === (preferredPlanId ?? currentSubscription?.planId)) ?? activePlans[0];
        const startDate = currentSubscription
          ? getRenewalStartDate(currentSubscription.endDate, todayISO())
          : todayISO();
        reset({
          planId: preferred?.id ?? '',
          startDate,
          registrationFee: paisaToTakaInput(preferred?.registrationFeePaisa ?? 0),
          discount: '0',
          initialPayment: '',
          method: 'cash',
          referenceNumber: '',
          notes: ''
        });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setPlansLoading(false);
        setPlansError(errorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [open, preferredPlanId, currentSubscription, reset]);

  const selectedPlanId = watch('planId');
  useEffect(() => {
    if (!open) return;
    const plan = plans.find((item) => item.id === selectedPlanId);
    if (plan) setValue('registrationFee', paisaToTakaInput(plan.registrationFeePaisa));
  }, [plans, selectedPlanId, open, setValue]);

  const selectedPlan = plans.find((plan) => plan.id === selectedPlanId);
  const registrationFeePaisa = parseTakaToPaisa(watch('registrationFee'));
  const discountPaisa = parseTakaToPaisa(watch('discount'));
  const initialPaymentPaisa = parseTakaToPaisa(watch('initialPayment')) ?? 0;
  const totalPayablePaisa =
    selectedPlan && registrationFeePaisa !== null && discountPaisa !== null
      ? calculateTotalPayable({
          planPricePaisa: selectedPlan.pricePaisa,
          registrationFeePaisa,
          discountPaisa
        })
      : null;
  const balanceAfter =
    totalPayablePaisa !== null && initialPaymentPaisa >= 0 ? Math.max(0, totalPayablePaisa - initialPaymentPaisa) : null;

  async function submit(values: MembershipFormValues) {
    setServerError(null);
    const plan = plans.find((item) => item.id === values.planId);
    if (!plan) {
      setServerError('Choose an active membership plan.');
      return;
    }
    const registrationFeePaisa = parseTakaToPaisa(values.registrationFee);
    const discountPaisa = parseTakaToPaisa(values.discount);
    const initialPaisa = values.initialPayment === '' ? 0 : parseTakaToPaisa(values.initialPayment);
    if (registrationFeePaisa === null || discountPaisa === null || initialPaisa === null) {
      setServerError('Check the amount fields and try again.');
      return;
    }
    if (discountPaisa > plan.pricePaisa + registrationFeePaisa) {
      setError('discount', { message: 'Discount cannot be more than the plan price plus registration fee.' });
      return;
    }
    const total = calculateTotalPayable({
      planPricePaisa: plan.pricePaisa,
      registrationFeePaisa,
      discountPaisa
    });
    if (initialPaisa > total) {
      setError('initialPayment', { message: 'Initial payment cannot be more than the total payable.' });
      return;
    }
    try {
      const subscription = await api().subscriptions.create({
        memberId,
        planId: plan.id,
        startDate: values.startDate,
        registrationFeePaisa,
        discountPaisa,
        notes: values.notes || null,
        initialPayment:
          initialPaisa > 0
            ? {
                amountPaisa: initialPaisa,
                method: values.method,
                referenceNumber: values.referenceNumber || null,
                paidAt: new Date(localDateTimeInput()).toISOString(),
                notes: null
              }
            : null,
        idempotencyKey: idempotencyKey.current
      });
      toast.success(
        isRenewal
          ? `${memberName}'s ${plan.name} membership was renewed${initialPaisa > 0 ? ' and the payment was recorded' : ''}.`
          : `${plan.name} membership started for ${memberName}${initialPaisa > 0 ? ' and the payment was recorded' : ''}.`
      );
      onSaved(subscription);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isRenewal ? 'Renew membership' : 'Start membership'}
      description={`${memberName}${currentSubscription ? ` · current plan: ${currentSubscription.planName}` : ''}`}
      size="md"
    >
      {plansLoading ? (
        <div className="drawer-body">
          <div className="empty-inline">Loading membership plans…</div>
        </div>
      ) : plansError ? (
        <div className="drawer-body">
          <FormError message={plansError} />
        </div>
      ) : plans.length === 0 ? (
        <div className="drawer-body">
          <EmptyState
            icon={<CalendarPlus size={21} aria-hidden="true" />}
            title="No active membership plans"
            description="Create or activate a membership plan before selling a membership."
            action={
              <ButtonLink to="/plans" variant="secondary" size="sm">
                Open plans
              </ButtonLink>
            }
          />
        </div>
      ) : (
        <form className="drawer-form" onSubmit={handleSubmit(submit)} noValidate>
          <div className="drawer-body">
            <FormError message={serverError} />
            <FormSection title="Membership">
              <FormGrid>
                <SelectField label="Plan" required {...register('planId')} error={errors.planId?.message}>
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name} — {formatMoney(plan.pricePaisa)}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  label="Start date"
                  type="date"
                  required
                  {...register('startDate')}
                  error={errors.startDate?.message}
                  hint={selectedPlan ? `Covers ${durationLabel(selectedPlan.durationDays)}.` : undefined}
                />
              </FormGrid>
              {currentSubscription && isRenewal ? (
                <p className="form-note">
                  <RefreshCw size={14} aria-hidden="true" />
                  The new period is added after the current membership. The existing record stays intact.
                </p>
              ) : null}
            </FormSection>

            <FormSection title="Pricing">
              <FormGrid>
                <TextField
                  label="Plan price"
                  value={selectedPlan ? formatMoney(selectedPlan.pricePaisa) : '—'}
                  readOnly
                  tabIndex={-1}
                  className="input--readonly"
                  aria-label="Plan price"
                />
                <TextField
                  label="Registration fee (৳)"
                  required
                  inputMode="decimal"
                  {...register('registrationFee')}
                  error={errors.registrationFee?.message}
                />
                <TextField
                  label="Discount (৳)"
                  inputMode="decimal"
                  placeholder="0"
                  {...register('discount')}
                  error={errors.discount?.message}
                />
                <div className="field">
                  <span className="field__label">Total payable</span>
                  <div className="money-summary__value">{totalPayablePaisa !== null ? formatMoney(totalPayablePaisa) : '—'}</div>
                </div>
              </FormGrid>
            </FormSection>

            <FormSection title="Initial payment">
              <FormGrid>
                <TextField
                  label="Amount received now (৳)"
                  inputMode="decimal"
                  placeholder="0"
                  hint="Leave blank to keep the full amount as dues."
                  {...register('initialPayment')}
                  error={errors.initialPayment?.message}
                />
                <SelectField label="Payment method" {...register('method')} error={errors.method?.message}>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="bank">Bank transfer</option>
                  <option value="mobile">Mobile payment</option>
                </SelectField>
                <TextField
                  label="Reference number"
                  placeholder="Optional transaction reference"
                  {...register('referenceNumber')}
                  error={errors.referenceNumber?.message}
                />
                <div className="field">
                  <span className="field__label">Balance after this payment</span>
                  <div className="money-summary__value money-summary__value--secondary">
                    {balanceAfter !== null ? formatMoney(balanceAfter) : '—'}
                  </div>
                </div>
              </FormGrid>
            </FormSection>

            <FormSection title="Notes">
              <TextareaField
                label="Membership notes"
                rows={2}
                placeholder="Optional — discounts, special arrangements or reasons."
                {...register('notes')}
                error={errors.notes?.message}
              />
            </FormSection>
          </div>
          <div className="drawer-actions">
            <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={isSubmitting}>
              {isRenewal ? 'Renew membership' : 'Start membership'}
            </Button>
          </div>
        </form>
      )}
    </Drawer>
  );
}
