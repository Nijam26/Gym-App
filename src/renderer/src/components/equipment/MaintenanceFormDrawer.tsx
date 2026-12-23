import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Wrench } from 'lucide-react';
import { addDaysToDate, isValidDateOnly, todayISO } from '@shared/dates';
import { parseTakaToPaisa, paisaToTakaInput } from '@shared/money';
import type { EquipmentView } from '@shared/types';
import { api, errorMessage } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Overlay';
import { FormError, FormGrid, FormSection, TextField, TextareaField } from '../ui/Form';

const maintenanceFormSchema = z.object({
  maintenanceDate: z.string().refine((value) => isValidDateOnly(value), 'Enter a valid maintenance date'),
  description: z.string().trim().min(2, 'Describe the maintenance performed').max(500, 'Description is too long'),
  cost: z.string().trim().refine((value) => {
    const parsed = parseTakaToPaisa(value);
    return parsed !== null && parsed >= 0;
  }, 'Enter a valid cost'),
  performedBy: z.string().trim().max(120, 'Name is too long'),
  nextDueDate: z.string().refine((value) => value === '' || isValidDateOnly(value), 'Enter a valid date')
});

type MaintenanceFormValues = z.infer<typeof maintenanceFormSchema>;

export function MaintenanceFormDrawer({
  open,
  equipment,
  onClose,
  onSaved
}: {
  open: boolean;
  equipment: EquipmentView | null;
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
    formState: { errors, isSubmitting }
  } = useForm<MaintenanceFormValues>({
    resolver: zodResolver(maintenanceFormSchema),
    defaultValues: {
      maintenanceDate: todayISO(),
      description: '',
      cost: '0',
      performedBy: '',
      nextDueDate: ''
    }
  });

  useEffect(() => {
    if (!open || !equipment) return;
    setServerError(null);
    const suggested =
      equipment.maintenanceIntervalDays
        ? addDaysToDate(todayISO(), equipment.maintenanceIntervalDays)
        : equipment.nextMaintenanceDate ?? '';
    reset({
      maintenanceDate: todayISO(),
      description: '',
      cost: '0',
      performedBy: '',
      nextDueDate: suggested
    });
  }, [open, equipment, reset]);

  async function submit(values: MaintenanceFormValues) {
    if (!equipment) return;
    setServerError(null);
    const costPaisa = parseTakaToPaisa(values.cost);
    if (costPaisa === null) {
      setServerError('Enter a valid maintenance cost.');
      return;
    }
    try {
      const saved = await api().equipment.addMaintenance({
        equipmentId: equipment.id,
        maintenanceDate: values.maintenanceDate,
        description: values.description,
        costPaisa,
        performedBy: values.performedBy || null,
        nextDueDate: values.nextDueDate || null
      });
      toast.success(`Maintenance was logged for ${saved.name}.${costPaisa > 0 ? ' The cost was added to expenses.' : ''}`);
      onSaved();
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  const costPreview = parseTakaToPaisa(watch('cost')) ?? 0;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Log maintenance"
      description={equipment ? `${equipment.name} · ${equipment.category}` : ''}
      size="md"
    >
      <form className="drawer-form" onSubmit={handleSubmit(submit)} noValidate>
        <div className="drawer-body">
          <FormError message={serverError} />
          <FormSection title="Maintenance record">
            <FormGrid>
              <TextField label="Maintenance date" type="date" required {...register('maintenanceDate')} error={errors.maintenanceDate?.message} />
              <TextField
                label="Next due date"
                type="date"
                hint="Leave as suggested or set manually."
                {...register('nextDueDate')}
                error={errors.nextDueDate?.message}
              />
              <TextField label="Cost (৳)" required inputMode="decimal" {...register('cost')} error={errors.cost?.message} />
              <TextField label="Performed by" placeholder="Optional technician name" {...register('performedBy')} error={errors.performedBy?.message} />
            </FormGrid>
            <TextareaField
              label="Description"
              required
              rows={2}
              placeholder="e.g. Replaced belt and lubricated rollers"
              {...register('description')}
              error={errors.description?.message}
            />
          </FormSection>
          {costPreview > 0 ? (
            <p className="form-note">
              <Wrench size={14} aria-hidden="true" />
              {paisaToTakaInput(costPreview)} taka will be recorded as an equipment maintenance expense.
            </p>
          ) : null}
        </div>
        <div className="drawer-actions">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={isSubmitting} icon={<Wrench size={15} aria-hidden="true" />}>
            Log maintenance
          </Button>
        </div>
      </form>
    </Drawer>
  );
}
