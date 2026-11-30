'use client';

import { Alert, Button, Checkbox, Field } from '@cozomia/ui';
import { Lock, Mail, Smartphone, UserPlus, UserRound } from 'lucide-react';
import { registerSchema } from '@cozomia/validation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { IconInput, IconPhoneInput, PasswordInput } from '@/components/forms/icon-inputs';
import { trackConversion } from '@/components/site/consent-events';
import { api } from '@/lib/api/client';
import { ResendVerification } from './resend-verification';
import { useApiForm } from './use-api-form';

export function RegisterForm() {
  const t = useTranslations('auth');
  const [doneFor, setDoneFor] = useState<string | null>(null);
  const { form, formError, handle } = useApiForm(registerSchema, {
    defaultValues: { firstName: '', lastName: '', email: '', phone: '', password: '', marketingEmailConsent: false },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = handle(async (values) => {
    await api('/auth/register', { method: 'POST', body: values, noRefresh: true });
    trackConversion('sign_up');
    setDoneFor(values.email);
  });

  if (doneFor) {
    return (
      <div className="grid gap-6">
        <Alert tone="success" title={t('registerDoneTitle')}>
          {t('registerDone', { email: doneFor })}
        </Alert>
        <ResendVerification email={doneFor} />
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="firstName" label={t('firstName')} error={errors.firstName?.message}>
          <IconInput icon={UserRound} autoComplete="given-name" {...form.register('firstName')} />
        </Field>
        <Field id="lastName" label={t('lastName')} error={errors.lastName?.message}>
          <IconInput icon={UserRound} autoComplete="family-name" {...form.register('lastName')} />
        </Field>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="email" label={t('email')} error={errors.email?.message}>
          <IconInput icon={Mail} type="email" autoComplete="email" placeholder="ornek@eposta.com" {...form.register('email')} />
        </Field>
        <Field id="phone" label="Cep telefonu" error={errors.phone?.message}>
          <IconPhoneInput icon={Smartphone} {...form.register('phone')} />
        </Field>
      </div>
      <Field id="password" label={t('password')} hint={t('passwordHint')} error={errors.password?.message}>
        <PasswordInput icon={Lock} autoComplete="new-password" {...form.register('password')} />
      </Field>
      <div className="grid gap-1.5">
        <label className="flex gap-3 text-sm leading-relaxed">
          <Checkbox
            aria-invalid={errors.acceptPrivacyNotice ? true : undefined}
            aria-describedby={errors.acceptPrivacyNotice ? 'privacy-error' : undefined}
            {...form.register('acceptPrivacyNotice')}
          />
          <span>
            {t.rich('privacyAck', {
              link: (chunks) => (
                <Link href="/kvkk-aydinlatma-metni" target="_blank" className="underline underline-offset-4">
                  {chunks}
                </Link>
              ),
            })}
          </span>
        </label>
        {errors.acceptPrivacyNotice ? (
          <p id="privacy-error" role="alert" className="text-xs text-danger">
            {errors.acceptPrivacyNotice.message}
          </p>
        ) : null}
      </div>
      <label className="flex gap-3 text-sm leading-relaxed text-muted">
        <Checkbox {...form.register('marketingEmailConsent')} />
        <span>{t('marketingConsent')}</span>
      </label>
      <Button type="submit" size="lg" loading={isSubmitting}>
        <UserPlus className="size-4" aria-hidden />
        {t('registerTitle')}
      </Button>
      <p className="text-center text-sm text-muted">
        {t('haveAccount')}{' '}
        <Link href="/giris" className="font-medium text-ink underline underline-offset-4">
          {t('loginTitle')}
        </Link>
      </p>
    </form>
  );
}
