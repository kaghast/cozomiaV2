'use client';

import { type MeDto } from '@cozomia/shared';
import { Alert, Button, Field, Input } from '@cozomia/ui';
import { loginSchema } from '@cozomia/validation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api/client';
import { useApiForm } from './use-api-form';

export function LoginForm({ next }: { next: string | null }) {
  const t = useTranslations('auth');
  const { form, formError, handle } = useApiForm(loginSchema, { defaultValues: { email: '', password: '' } });
  const [unverified, setUnverified] = useState(false);
  const { errors, isSubmitting } = form.formState;

  const onSubmit = handle(async (values) => {
    setUnverified(false);
    try {
      await api('/auth/login', { method: 'POST', body: values, noRefresh: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') setUnverified(true);
      throw err;
    }
    const me = await api<{ data: MeDto }>('/me');
    window.location.assign(next ?? (me.data.isStaff ? '/yonetim' : '/hesabim'));
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      {formError ? (
        <Alert tone="danger">
          {formError}
          {unverified ? (
            <>
              {' '}
              <Link className="underline" href={`/kayit?dogrulama=${encodeURIComponent(form.getValues('email'))}`}>
                {t('notVerifiedHelp')}
              </Link>
            </>
          ) : null}
        </Alert>
      ) : null}
      <Field id="email" label={t('email')} error={errors.email?.message}>
        <Input type="email" autoComplete="email" {...form.register('email')} />
      </Field>
      <Field id="password" label={t('password')} error={errors.password?.message}>
        <Input type="password" autoComplete="current-password" {...form.register('password')} />
      </Field>
      <div className="flex justify-end text-sm">
        <Link href="/sifremi-unuttum" className="text-muted underline-offset-4 hover:underline">
          {t('forgotLink')}
        </Link>
      </div>
      <Button type="submit" size="lg" loading={isSubmitting}>
        {t('loginTitle')}
      </Button>
      <p className="text-center text-sm text-muted">
        {t('noAccount')}{' '}
        <Link href="/kayit" className="font-medium text-ink underline underline-offset-4">
          {t('registerTitle')}
        </Link>
      </p>
    </form>
  );
}
