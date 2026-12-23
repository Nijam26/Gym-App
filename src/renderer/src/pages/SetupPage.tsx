import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2 } from 'lucide-react';
import type { SessionUser } from '@shared/types';
import { AuthLayout } from '../components/layout/AuthLayout';
import { Button } from '../components/ui/Button';
import { CheckboxField, FormError, FormGrid, TextField } from '../components/ui/Form';
import { api, errorMessage } from '../lib/api';

const setupFormSchema = z
  .object({
    gymName: z.string().trim().min(2, 'Enter your gym name'),
    fullName: z.string().trim().min(2, 'Enter your full name'),
    username: z
      .string()
      .trim()
      .min(3, 'Use at least 3 characters')
      .regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dots, dashes or underscores'),
    password: z.string().min(8, 'Use at least 8 characters'),
    confirmPassword: z.string(),
    seedStarterPlans: z.boolean()
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword']
  });

type SetupFormValues = z.infer<typeof setupFormSchema>;

export function SetupPage({ onSetup }: { onSetup: (user: SessionUser) => void }) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<SetupFormValues>({
    resolver: zodResolver(setupFormSchema),
    defaultValues: {
      gymName: '',
      fullName: '',
      username: 'owner',
      password: '',
      confirmPassword: '',
      seedStarterPlans: true
    }
  });

  async function submit(values: SetupFormValues) {
    setServerError(null);
    try {
      const user = await api().auth.setup({
        gymName: values.gymName,
        fullName: values.fullName,
        username: values.username,
        password: values.password,
        seedStarterPlans: values.seedStarterPlans
      });
      onSetup(user);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <AuthLayout
      title="Set up your gym"
      subtitle="Create the owner account and the local database for this computer. This takes less than a minute."
    >
      <form className="auth-form" onSubmit={handleSubmit(submit)} noValidate>
        <FormError message={serverError} />
        <TextField
          label="Gym name"
          placeholder="e.g. Iron House Fitness"
          autoFocus
          icon={<Building2 size={16} aria-hidden="true" />}
          {...register('gymName')}
          error={errors.gymName?.message}
        />
        <FormGrid>
          <TextField
            label="Owner full name"
            placeholder="Your name"
            autoComplete="name"
            {...register('fullName')}
            error={errors.fullName?.message}
          />
          <TextField
            label="Username"
            autoComplete="username"
            {...register('username')}
            error={errors.username?.message}
          />
        </FormGrid>
        <FormGrid>
          <TextField
            label="Password"
            type="password"
            autoComplete="new-password"
            hint="At least 8 characters."
            {...register('password')}
            error={errors.password?.message}
          />
          <TextField
            label="Confirm password"
            type="password"
            autoComplete="new-password"
            {...register('confirmPassword')}
            error={errors.confirmPassword?.message}
          />
        </FormGrid>
        <CheckboxField
          label="Start with four editable membership plans"
          hint="Monthly, 3 months, 6 months and annual, with starter pricing."
          {...register('seedStarterPlans')}
        />
        <Button type="submit" variant="primary" loading={isSubmitting}>
          Create workspace
        </Button>
      </form>
      <p className="auth-footnote">
        Everything is stored locally in a SQLite database. You can back it up or move it later from Settings.
      </p>
    </AuthLayout>
  );
}
