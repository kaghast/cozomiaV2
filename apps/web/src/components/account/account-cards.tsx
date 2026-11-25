'use client';

import { type MeDto, type SessionDto } from '@cozomia/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Field,
  Input,
  Spinner,
} from '@cozomia/ui';
import { changePasswordSchema, updateProfileSchema } from '@cozomia/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useApiForm } from '@/components/auth/use-api-form';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

export function ProfileCard({ me }: { me: MeDto }) {
  const t = useTranslations();
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const { form, formError, handle } = useApiForm(updateProfileSchema, {
    defaultValues: { firstName: me.firstName, lastName: me.lastName, phone: me.phone ?? '' },
  });
  const { errors, isSubmitting } = form.formState;
  const onSubmit = handle(async (values) => {
    setSaved(false);
    await api('/me', { method: 'PATCH', body: { ...values, phone: values.phone || null } });
    setSaved(true);
    router.refresh();
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('account.profile')}</CardTitle>
        <CardDescription>{me.email}</CardDescription>
      </CardHeader>
      <CardBody>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          {formError ? <Alert tone="danger">{formError}</Alert> : null}
          {saved ? <Alert tone="success">{t('common.saved')}</Alert> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="firstName" label={t('auth.firstName')} error={errors.firstName?.message}>
              <Input autoComplete="given-name" {...form.register('firstName')} />
            </Field>
            <Field id="lastName" label={t('auth.lastName')} error={errors.lastName?.message}>
              <Input autoComplete="family-name" {...form.register('lastName')} />
            </Field>
          </div>
          <Field id="phone" label={t('account.phone')} hint={t('account.phoneHint')} error={errors.phone?.message}>
            <Input type="tel" autoComplete="tel" {...form.register('phone', { setValueAs: (v: string) => v || null })} />
          </Field>
          <div>
            <Button type="submit" loading={isSubmitting}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

export function PasswordCard() {
  const t = useTranslations();
  const [done, setDone] = useState(false);
  const { form, formError, handle } = useApiForm(changePasswordSchema, {
    defaultValues: { currentPassword: '', newPassword: '' },
  });
  const { errors, isSubmitting } = form.formState;
  const onSubmit = handle(async (values) => {
    setDone(false);
    await api('/me/password', { method: 'POST', body: values });
    form.reset();
    setDone(true);
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('account.security')}</CardTitle>
      </CardHeader>
      <CardBody>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          {formError ? <Alert tone="danger">{formError}</Alert> : null}
          {done ? <Alert tone="success">{t('account.passwordChanged')}</Alert> : null}
          <Field id="currentPassword" label={t('account.currentPassword')} error={errors.currentPassword?.message}>
            <Input type="password" autoComplete="current-password" {...form.register('currentPassword')} />
          </Field>
          <Field id="newPassword" label={t('auth.newPassword')} hint={t('auth.passwordHint')} error={errors.newPassword?.message}>
            <Input type="password" autoComplete="new-password" {...form.register('newPassword')} />
          </Field>
          <div>
            <Button type="submit" loading={isSubmitting}>
              {t('account.changePassword')}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

function describeAgent(ua: string | null): string {
  if (!ua) return '—';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : null;
  const os = /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Linux/.test(ua) ? 'Linux' : null;
  return [browser, os].filter(Boolean).join(' · ') || ua.slice(0, 60);
}

export function SessionsCard() {
  const t = useTranslations('account');
  const format = useFormatter();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const sessions = useQuery({
    queryKey: ['me', 'sessions'],
    queryFn: () => api<{ data: SessionDto[] }>('/auth/sessions').then((r) => r.data),
  });
  const revoke = useMutation({
    mutationFn: (familyId: string) => api(`/auth/sessions/${familyId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['me', 'sessions'] }),
    onError: (err) => setError(errorMessage(err)),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('sessions')}</CardTitle>
        <CardDescription>{t('sessionsLead')}</CardDescription>
      </CardHeader>
      <CardBody className="grid gap-3">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {sessions.isPending ? <Spinner className="size-5" /> : null}
        {sessions.error ? <Alert tone="danger">{errorMessage(sessions.error)}</Alert> : null}
        <ul className="divide-y divide-line">
          {sessions.data?.map((s) => (
            <li key={s.familyId} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="flex items-center gap-2 font-medium">
                  {s.client === 'MOBILE' ? t('mobileApp') : describeAgent(s.userAgent)}
                  {s.current ? <Badge tone="accent">{t('thisDevice')}</Badge> : null}
                </p>
                <p className="text-sm text-muted">
                  {t('lastUsed')}: {format.dateTime(new Date(s.lastUsedAt), { dateStyle: 'medium', timeStyle: 'short' })}
                </p>
              </div>
              {!s.current ? (
                <ConfirmDialog
                  trigger={
                    <Button variant="outline" size="sm">
                      {t('revoke')}
                    </Button>
                  }
                  title={t('revokeTitle')}
                  description={t('revokeBody')}
                  confirmLabel={t('revoke')}
                  onConfirm={() => revoke.mutateAsync(s.familyId).then(() => undefined)}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
