import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ReceiptText, Save } from 'lucide-react';
import { isValidDateOnly, todayISO } from '@shared/dates';
import { parseTakaToPaisa, paisaToTakaInput } from '@shared/money';
import type { ExpenseCategory, ExpenseInput, ExpenseView } from '@shared/types';
import { api, errorMessage } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { FormError, FormGrid, FormSection, SelectField, TextField, TextareaField } from '../ui/Form';

const expenseFormSchema = z.object({
  categoryId: z.string().min(1, 'Choose a category'),
  description: z.string().trim().min(2, 'Describe this expense').max(500, 'Description is too long'),
  amount: z.string().trim().refine((value) => {
    const parsed = parseTakaToPaisa(value);
    return parsed !== null && parsed > 0;
  }, 'Enter an amount greater than zero'),
  expenseDate: z.string().refine((value) => isValidDateOnly(value), 'Enter a valid expense date'),
  paymentMethod: z.enum(['', 'cash', 'card', 'bank', 'mobile']),
  referenceNumber: z.string().trim().max(100, 'Reference is too long'),
  notes: z.string().trim().max(1000, 'Notes are too long')
});

type ExpenseFormValues = z.infer<typeof expenseFormSchema>;

function defaultsFor(expense?: ExpenseView | null, fallbackCategoryId = ''): ExpenseFormValues {
  return {
    categoryId: expense?.categoryId ?? fallbackCategoryId,
    description: expense?.description ?? '',
    amount: paisaToTakaInput(expense?.amountPaisa ?? 0),
    expenseDate: expense?.expenseDate ?? todayISO(),
    paymentMethod: expense?.paymentMethod ?? '',
    referenceNumber: expense?.referenceNumber ?? '',
    notes: expense?.notes ?? ''
  };
}

export function ExpenseFormDrawer({
  open,
  expense,
  categories,
  onClose,
  onSaved
}: {
  open: boolean;
  expense?: ExpenseView | null;
  categories: ExpenseCategory[];
  onClose: () => void;
  onSaved: (expense: ExpenseView) => void;
}) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const isEdit = Boolean(expense);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting }
  } = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseFormSchema),
    defaultValues: defaultsFor(expense)
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    const firstActive = categories.find((category) => category.isActive)?.id ?? '';
    reset(defaultsFor(expense, firstActive));
  }, [open, expense, categories, reset]);

  async function submit(values: ExpenseFormValues) {
    setServerError(null);
    const amountPaisa = parseTakaToPaisa(values.amount);
    if (amountPaisa === null || amountPaisa <= 0) {
      setServerError('Enter a valid expense amount.');
      return;
    }
    const input: ExpenseInput = {
      categoryId: values.categoryId,
      description: values.description,
      amountPaisa,
      expenseDate: values.expenseDate,
      paymentMethod: values.paymentMethod || null,
      referenceNumber: values.referenceNumber || null,
      notes: values.notes || null
    };
    try {
      const saved = expense ? await api().expenses.update(expense.id, input) : await api().expenses.create(input);
      toast.success(expense ? 'Expense was updated.' : `Expense ${saved.description} was recorded.`);
      onSaved(saved);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  const selectableCategories = categories.filter(
    (category) => category.isActive || category.id === expense?.categoryId
  );

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit expense' : 'Record expense'}
      description="Operating costs such as rent, utilities, supplies and maintenance."
      size="md"
    >
      <form className="drawer-form" onSubmit={handleSubmit(submit)} noValidate>
        <div className="drawer-body">
          <FormError message={serverError} />
          <FormSection title="Expense">
            <FormGrid>
              <SelectField label="Category" required {...register('categoryId')} error={errors.categoryId?.message}>
                {selectableCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                    {category.isActive ? '' : ' (inactive)'}
                  </option>
                ))}
              </SelectField>
              <TextField label="Expense date" type="date" required {...register('expenseDate')} error={errors.expenseDate?.message} />
              <TextField label="Amount (৳)" required inputMode="decimal" {...register('amount')} error={errors.amount?.message} />
              <SelectField label="Payment method" {...register('paymentMethod')} error={errors.paymentMethod?.message}>
                <option value="">Not recorded</option>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="bank">Bank transfer</option>
                <option value="mobile">Mobile payment</option>
              </SelectField>
            </FormGrid>
            <TextField
              label="Description"
              required
              placeholder="What was paid for?"
              {...register('description')}
              error={errors.description?.message}
            />
            <FormGrid>
              <TextField
                label="Reference number"
                placeholder="Optional invoice or transaction reference"
                {...register('referenceNumber')}
                error={errors.referenceNumber?.message}
              />
            </FormGrid>
            <TextareaField label="Notes" rows={2} placeholder="Optional" {...register('notes')} error={errors.notes?.message} />
          </FormSection>
          <p className="form-note">
            <ReceiptText size={14} aria-hidden="true" />
            Expenses reduce the gym's net income in reports. Cash collection and expenses are tracked separately.
          </p>
        </div>
        <div className="drawer-actions">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={isSubmitting} icon={<Save size={15} aria-hidden="true" />}>
            {isEdit ? 'Save changes' : 'Record expense'}
          </Button>
        </div>
      </form>
    </Drawer>
  );
}
