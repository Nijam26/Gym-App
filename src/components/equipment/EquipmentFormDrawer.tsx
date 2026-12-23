import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Save } from 'lucide-react';
import { EQUIPMENT_CONDITIONS } from '@shared/constants';
import { addDaysToDate, isValidDateOnly } from '@shared/dates';
import { formatDate } from '@shared/dates';
import { parseTakaToPaisa, paisaToTakaInput } from '@shared/money';
import type { EquipmentInput, EquipmentView } from '@shared/types';
import { api, errorMessage } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { FormError, FormGrid, FormSection, SelectField, TextField, TextareaField } from '../ui/Form';

const equipmentFormSchema = z.object({
  name: z.string().trim().min(2, 'Enter the equipment name').max(140, 'Name is too long'),
  category: z.string().trim().min(2, 'Enter a category').max(80, 'Category is too long'),
  brand: z.string().trim().max(100, 'Brand is too long'),
  serialNumber: z.string().trim().max(100, 'Serial number is too long'),
  purchaseDate: z.string().refine((value) => value === '' || isValidDateOnly(value), 'Enter a valid purchase date'),
  purchaseCost: z.string().trim().refine((value) => {
    if (value === '') return true;
    const parsed = parseTakaToPaisa(value);
    return parsed !== null && parsed >= 0;
  }, 'Enter a valid purchase cost'),
  condition: z.enum(EQUIPMENT_CONDITIONS),
  location: z.string().trim().max(120, 'Location is too long'),
  maintenanceIntervalDays: z.string().trim().refine((value) => {
    if (value === '') return true;
    return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 3650;
  }, 'Enter an interval between 1 and 3650 days, or leave blank'),
  lastMaintenanceDate: z.string().refine((value) => value === '' || isValidDateOnly(value), 'Enter a valid date'),
  nextMaintenanceDate: z.string().refine((value) => value === '' || isValidDateOnly(value), 'Enter a valid date'),
  notes: z.string().trim().max(2000, 'Notes are too long')
});

type EquipmentFormValues = z.infer<typeof equipmentFormSchema>;

function defaultsFor(equipment?: EquipmentView | null): EquipmentFormValues {
  return {
    name: equipment?.name ?? '',
    category: equipment?.category ?? '',
    brand: equipment?.brand ?? '',
    serialNumber: equipment?.serialNumber ?? '',
    purchaseDate: equipment?.purchaseDate ?? '',
    purchaseCost: paisaToTakaInput(equipment?.purchaseCostPaisa ?? 0),
    condition: equipment?.condition ?? 'good',
    location: equipment?.location ?? '',
    maintenanceIntervalDays: equipment?.maintenanceIntervalDays ? String(equipment.maintenanceIntervalDays) : '',
    lastMaintenanceDate: equipment?.lastMaintenanceDate ?? '',
    nextMaintenanceDate: equipment?.nextMaintenanceDate ?? '',
    notes: equipment?.notes ?? ''
  };
}

export function EquipmentFormDrawer({
  open,
  equipment,
  onClose,
  onSaved
}: {
  open: boolean;
  equipment?: EquipmentView | null;
  onClose: () => void;
  onSaved: (equipment: EquipmentView) => void;
}) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const isEdit = Boolean(equipment);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting }
  } = useForm<EquipmentFormValues>({
    resolver: zodResolver(equipmentFormSchema),
    defaultValues: defaultsFor(equipment)
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    reset(defaultsFor(equipment));
  }, [open, equipment, reset]);

  const interval = Number(watch('maintenanceIntervalDays'));
  const lastDate = watch('lastMaintenanceDate');
  const purchaseDate = watch('purchaseDate');
  const suggestedNext =
    Number.isInteger(interval) && interval > 0
      ? lastDate && isValidDateOnly(lastDate)
        ? addDaysToDate(lastDate, interval)
        : purchaseDate && isValidDateOnly(purchaseDate)
          ? addDaysToDate(purchaseDate, interval)
          : null
      : null;

  async function submit(values: EquipmentFormValues) {
    setServerError(null);
    const costPaisa = values.purchaseCost === '' ? 0 : parseTakaToPaisa(values.purchaseCost);
    if (costPaisa === null) {
      setServerError('Enter a valid purchase cost.');
      return;
    }
    const input: EquipmentInput = {
      name: values.name,
      category: values.category,
      brand: values.brand || null,
      serialNumber: values.serialNumber || null,
      purchaseDate: values.purchaseDate || null,
      purchaseCostPaisa: costPaisa,
      condition: values.condition,
      location: values.location || null,
      maintenanceIntervalDays: values.maintenanceIntervalDays === '' ? null : Number(values.maintenanceIntervalDays),
      lastMaintenanceDate: values.lastMaintenanceDate || null,
      nextMaintenanceDate: values.nextMaintenanceDate || null,
      notes: values.notes || null
    };
    try {
      const saved = equipment ? await api().equipment.update(equipment.id, input) : await api().equipment.create(input);
      toast.success(equipment ? `${saved.name} was updated.` : `${saved.name} was added to equipment.`);
      onSaved(saved);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit equipment' : 'Add equipment'}
      description="Track gym assets, their condition and when maintenance is due."
      size="md"
    >
      <form className="drawer-form" onSubmit={handleSubmit(submit)} noValidate>
        <div className="drawer-body">
          <FormError message={serverError} />
          <FormSection title="Asset">
            <FormGrid>
              <TextField label="Name" required autoFocus placeholder="e.g. Treadmill 01" {...register('name')} error={errors.name?.message} />
              <TextField label="Category" required placeholder="e.g. Cardio" {...register('category')} error={errors.category?.message} />
              <TextField label="Brand" placeholder="Optional" {...register('brand')} error={errors.brand?.message} />
              <TextField label="Serial number" placeholder="Optional" {...register('serialNumber')} error={errors.serialNumber?.message} />
              <SelectField label="Condition" {...register('condition')} error={errors.condition?.message}>
                <option value="new">New</option>
                <option value="good">Good</option>
                <option value="fair">Fair</option>
                <option value="needs_repair">Needs repair</option>
                <option value="out_of_service">Out of service</option>
              </SelectField>
              <TextField label="Location" placeholder="e.g. Free weights area" {...register('location')} error={errors.location?.message} />
              <TextField label="Purchase date" type="date" {...register('purchaseDate')} error={errors.purchaseDate?.message} />
              <TextField label="Purchase cost (৳)" inputMode="decimal" {...register('purchaseCost')} error={errors.purchaseCost?.message} />
            </FormGrid>
          </FormSection>
          <FormSection title="Maintenance schedule">
            <FormGrid>
              <TextField
                label="Interval (days)"
                inputMode="numeric"
                placeholder="Optional, e.g. 90"
                hint={suggestedNext ? `Next service suggested ${formatDate(suggestedNext)}.` : 'Used to suggest the next service date.'}
                {...register('maintenanceIntervalDays')}
                error={errors.maintenanceIntervalDays?.message}
              />
              <div />
              <TextField label="Last maintenance" type="date" {...register('lastMaintenanceDate')} error={errors.lastMaintenanceDate?.message} />
              <TextField
                label="Next maintenance"
                type="date"
                hint="Leave blank to use the interval suggestion."
                {...register('nextMaintenanceDate')}
                error={errors.nextMaintenanceDate?.message}
              />
            </FormGrid>
          </FormSection>
          <FormSection title="Notes">
            <TextareaField label="Notes" rows={2} placeholder="Optional" {...register('notes')} error={errors.notes?.message} />
          </FormSection>
        </div>
        <div className="drawer-actions">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={isSubmitting} icon={<Save size={15} aria-hidden="true" />}>
            {isEdit ? 'Save changes' : 'Add equipment'}
          </Button>
        </div>
      </form>
    </Drawer>
  );
}
