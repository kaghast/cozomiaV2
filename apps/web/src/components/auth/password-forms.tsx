'use client';

import { Alert, Button, Field } from '@cozomia/ui';
import { Lock, Mail } from 'lucide-react';
import { IconInput, PasswordInput } from '@/components/forms/icon-inputs';
import { forgotPasswordSchema, resetPasswordSchema } from '@cozomia/validation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { useApiForm } from './use-api-form';

export function ForgotPasswordForm() {
  const t = useTranslations('auth');
  const [sent, setSent] = useState(false);
  const { form, formError, handle } = useApiForm(forgotPasswordSchema, { defaultValues: { email: '' } });
  const onSubmit = handle(async (values) => {
    await api('/auth/password/forgot', { method: 'POST', body: values, noRefresh: true });
    setSent(true);
  });
  if (sent) return <Alert tone="success">{t('forgotDone')}</Alert>;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <Field id="email" label={t('email')} error={form.formState.errors.email?.message}>
        <IconInput icon={Mail} type="email" autoComplete="email" placeholder="ornek@eposta.com" {...form.register('email')} />
      </Field>
      <Button type="submit" size="lg" loading={form.formState.isSubmitting}>
        {t('forgotSubmit')}
      </Button>
      <Link href="/giris" className="text-center text-sm text-muted underline-offset-4 hover:underline">
        {t('loginTitle')}
      </Link>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const t = useTranslations('auth');
  const [done, setDone] = useState(false);
  const { form, formError, handle } = useApiForm(resetPasswordSchema, { defaultValues: { token, password: '' } });
  const onSubmit = handle(async (values) => {
    await api('/auth/password/reset', { method: 'POST', body: values, noRefresh: true });
    setDone(true);
  });
  if (done) {
    return (
      <div className="grid gap-6">
        <Alert tone="success">{t('resetDone')}</Alert>
        <Button asChild size="lg">
          <Link href="/giris">{t('loginTitle')}</Link>
        </Button>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <Field
        id="password"
        label={t('newPassword')}
        hint={t('passwordHint')}
        error={form.formState.errors.password?.message}
      >
        <PasswordInput icon={Lock} autoComplete="new-password" {...form.register('password')} />
      </Field>
      <Button type="submit" size="lg" loading={form.formState.isSubmitting}>
        {t('resetSubmit')}
      </Button>
    </form>
  );
}
