import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { LogIn } from 'lucide-react';
import type { SessionUser } from '@shared/types';
import { AuthLayout } from '../components/layout/AuthLayout';
import { Button } from '../components/ui/Button';
import { FormError, TextField } from '../components/ui/Form';
import { api, errorMessage } from '../lib/api';

const loginFormSchema = z.object({
  username: z.string().trim().min(1, 'Enter your username'),
  password: z.string().min(1, 'Enter your password')
});

type LoginFormValues = z.infer<typeof loginFormSchema>;

export function LoginPage({ gymName, onLogin }: { gymName: string; onLogin: (user: SessionUser) => void }) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: { username: '', password: '' }
  });

  async function submit(values: LoginFormValues) {
    setServerError(null);
    try {
      const user = await api().auth.login(values);
      onLogin(user);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <AuthLayout title="Welcome back" subtitle={`Sign in to open the ${gymName} workspace.`}>
      <form className="auth-form" onSubmit={handleSubmit(submit)} noValidate>
        <FormError message={serverError} />
        <TextField label="Username" autoComplete="username" autoFocus {...register('username')} error={errors.username?.message} />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          {...register('password')}
          error={errors.password?.message}
        />
        <Button type="submit" variant="primary" size="md" loading={isSubmitting} icon={<LogIn size={16} aria-hidden="true" />}>
          Sign in
        </Button>
      </form>
      <p className="auth-footnote">
        Access is managed by the gym owner. If you have forgotten your password, ask an owner to reset it from
        Settings → Users.
      </p>
    </AuthLayout>
  );
}
