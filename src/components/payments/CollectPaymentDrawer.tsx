import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CircleCheckBig, HandCoins } from 'lucide-react';
import { formatDate } from '@shared/dates';
import { formatMoney, parseTakaToPaisa, paisaToTakaInput } from '@shared/money';
import type { MemberListRow, PaymentView, SubscriptionView } from '@shared/types';
import { api, errorMessage } from '../../lib/api';
import { localDateTimeInput } from '../../lib/format';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { EmptyState } from '../ui/Card';
import { FormError, FormGrid, FormSection, SelectField, TextField, TextareaField } from '../ui/Form';
import { MemberPicker, type MemberPickerSelection } from '../ui/MemberPicker';

const timestampValid = (value: string) => !Number.isNaN(new Date(value).getTime());

const paymentFormSchema = z.object({
  subscriptionId: z.string().min(1, 'Choose the membership to pay against'),
  amount: z
    .string()
    .trim()
    .refine((value) => {
      const parsed = parseTakaToPaisa(value);
      return parsed !== null && parsed > 0;
    }, 'Enter a payment amount greater than zero'),
  method: z.enum(['cash', 'card', 'bank', 'mobile']),
  paidAt: z.string().refine(timestampValid, 'Enter a valid payment date and time'),
  referenceNumber: z.string().trim().max(100, 'Reference is too long'),
  notes: z.string().trim().max(1000, 'Notes are too long')
});

type PaymentFormValues = z.infer<typeof paymentFormSchema>;

export function CollectPaymentDrawer({
  open,
  member,
  memberLocked = false,
  targetSubscriptionId,
  onClose,
  onSaved
}: {
  open: boolean;
  member?: MemberPickerSelection | null;
  memberLocked?: boolean;
  targetSubscriptionId?: string | null;
  onClose: () => void;
  onSaved: (payment: PaymentView) => void;
}) {
  const toast = useToast();
  const [selectedMember, setSelectedMember] = useState<MemberPickerSelection | null>(member ?? null);
  const [subscriptions, setSubscriptions] = useState<SubscriptionView[]>([]);
  const [loadingSubscriptions, setLoadingSubscriptions] = useState(false);
  const [subscriptionsError, setSubscriptionsError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const idempotencyKey = useRef(crypto.randomUUID());
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    setError,
    formState: { errors, isSubmitting }
  } = useForm<PaymentFormValues>({
    resolver: zodResolver(paymentFormSchema),
    defaultValues: {
      subscriptionId: '',
      amount: '',
      method: 'cash',
      paidAt: localDateTimeInput(),
      referenceNumber: '',
      notes: ''
    }
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    idempotencyKey.current = crypto.randomUUID();
    if (member) setSelectedMember(member);
    else if (!memberLocked) setSelectedMember(null);
  }, [open, member, memberLocked]);

  useEffect(() => {
    if (!open) return;
    if (!selectedMember) {
      setSubscriptions([]);
      setSubscriptionsError(null);
      return;
    }
    let active = true;
    setLoadingSubscriptions(true);
    setSubscriptionsError(null);
    setSubscriptions([]);
    api()
      .subscriptions.list({ memberId: selectedMember.id })
      .then((list) => {
        if (!active) return;
        const unpaid = list.filter((subscription) => subscription.status !== 'cancelled' && subscription.duePaisa > 0);
        setSubscriptions(unpaid);
        setLoadingSubscriptions(false);
        const target =
          unpaid.find((subscription) => subscription.id === targetSubscriptionId) ?? unpaid[0] ?? null;
        reset({
          subscriptionId: target?.id ?? '',
          amount: target ? paisaToTakaInput(target.duePaisa) : '',
          method: 'cash',
          paidAt: localDateTimeInput(),
          referenceNumber: '',
          notes: ''
        });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadingSubscriptions(false);
        setSubscriptionsError(errorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [open, selectedMember, targetSubscriptionId, reset]);

  const selectedId = watch('subscriptionId');
  const selectedSubscription = subscriptions.find((subscription) => subscription.id === selectedId) ?? null;
  const amountValue = parseTakaToPaisa(watch('amount'));
  const totalOutstanding = subscriptions.reduce((sum, subscription) => sum + subscription.duePaisa, 0);

  async function submit(values: PaymentFormValues) {
    setServerError(null);
    if (!selectedMember) {
      setServerError('Choose the member paying.');
      return;
    }
    const subscription = subscriptions.find((item) => item.id === values.subscriptionId);
    if (!subscription) {
      setServerError('Choose the membership to pay against.');
      return;
    }
    const amountPaisa = parseTakaToPaisa(values.amount);
    if (amountPaisa === null || amountPaisa <= 0) {
      setError('amount', { message: 'Enter a payment amount greater than zero.' });
      return;
    }
    if (amountPaisa > subscription.duePaisa) {
      setError('amount', { message: `This membership only has ${formatMoney(subscription.duePaisa)} due.` });
      return;
    }
    try {
      const payment = await api().payments.create({
        memberId: selectedMember.id,
        amountPaisa,
        method: values.method,
        referenceNumber: values.referenceNumber || null,
        paidAt: new Date(values.paidAt).toISOString(),
        notes: values.notes || null,
        allocations: [{ subscriptionId: subscription.id, amountPaisa }],
        idempotencyKey: idempotencyKey.current
      });
      toast.success(`${formatMoney(payment.amountPaisa)} received from ${payment.memberName}. Receipt ${payment.receiptNumber}.`);
      onSaved(payment);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Collect payment"
      description="Record cash actually received against a membership balance."
      size="md"
    >
      {!selectedMember && !memberLocked ? (
        <div className="drawer-body">
          <MemberPicker value={selectedMember} onChange={(value: MemberListRow | null) => setSelectedMember(value)} autoFocus />
          <p className="form-note">
            Search by name, phone or member ID. Only members with an outstanding balance will show a payment form.
          </p>
        </div>
      ) : loadingSubscriptions ? (
        <div className="drawer-body">
          <div className="empty-inline">Checking outstanding balances…</div>
        </div>
      ) : subscriptionsError ? (
        <div className="drawer-body">
          <FormError message={subscriptionsError} />
        </div>
      ) : subscriptions.length === 0 ? (
        <div className="drawer-body">
          <EmptyState
            icon={<CircleCheckBig size={22} aria-hidden="true" />}
            title="No outstanding dues"
            description={`${selectedMember?.fullName ?? 'This member'} has no unpaid membership balance to collect right now.`}
            action={
              <Button variant="secondary" onClick={onClose}>
                Close
              </Button>
            }
          />
        </div>
      ) : (
        <form className="drawer-form" onSubmit={handleSubmit(submit)} noValidate>
          <div className="drawer-body">
            <FormError message={serverError} />
            {selectedMember ? (
              <div className="payment-member">
                <span className="payment-member__label">Paying member</span>
                <span className="payment-member__name">{selectedMember.fullName}</span>
                <span className="payment-member__code">{selectedMember.memberCode}</span>
              </div>
            ) : null}
            <FormSection title="Payment">
              <SelectField
                label="Membership"
                required
                {...register('subscriptionId', {
                  onChange: (event) => {
                    const target = subscriptions.find((item) => item.id === event.target.value);
                    if (target) setValue('amount', paisaToTakaInput(target.duePaisa));
                  }
                })}
                error={errors.subscriptionId?.message}
                hint={`Total outstanding across ${subscriptions.length} ${subscriptions.length === 1 ? 'membership' : 'memberships'}: ${formatMoney(totalOutstanding)}`}
              >
                {subscriptions.map((subscription) => (
                  <option key={subscription.id} value={subscription.id}>
                    {subscription.planName} · {formatDate(subscription.startDate, 'dd MMM')}–{formatDate(subscription.endDate, 'dd MMM')} · {formatMoney(subscription.duePaisa)} due
                  </option>
                ))}
              </SelectField>
              <FormGrid>
                <TextField
                  label="Amount received (৳)"
                  required
                  inputMode="decimal"
                  {...register('amount')}
                  error={errors.amount?.message}
                  hint={
                    selectedSubscription
                      ? `${formatMoney(selectedSubscription.duePaisa)} currently due on this membership.`
                      : undefined
                  }
                />
                <SelectField label="Payment method" required {...register('method')} error={errors.method?.message}>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="bank">Bank transfer</option>
                  <option value="mobile">Mobile payment</option>
                </SelectField>
                <TextField
                  label="Payment date & time"
                  type="datetime-local"
                  required
                  {...register('paidAt')}
                  error={errors.paidAt?.message}
                />
                <TextField
                  label="Reference number"
                  placeholder="Optional"
                  {...register('referenceNumber')}
                  error={errors.referenceNumber?.message}
                />
              </FormGrid>
              <TextareaField
                label="Notes"
                rows={2}
                placeholder="Optional — installments, adjustment reasons or anything to remember."
                {...register('notes')}
                error={errors.notes?.message}
              />
            </FormSection>
            <div className="payment-balance">
              <div>
                <span>Balance after this payment</span>
                <strong>
                  {selectedSubscription && amountValue !== null && amountValue > 0
                    ? formatMoney(Math.max(0, selectedSubscription.duePaisa - amountValue))
                    : '—'}
                </strong>
              </div>
              <p>This records cash received now. Outstanding dues are reduced by the amount entered above.</p>
            </div>
          </div>
          <div className="drawer-actions">
            <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={isSubmitting} icon={<HandCoins size={15} aria-hidden="true" />}>
              Record payment
            </Button>
          </div>
        </form>
      )}
    </Drawer>
  );
}
