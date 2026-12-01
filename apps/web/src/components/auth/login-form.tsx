'use client';

import { type MeDto } from '@cozomia/shared';
import { Alert, Button, Field } from '@cozomia/ui';
import { KeyRound, Lock, LogIn, Mail } from 'lucide-react';
import { loginSchema } from '@cozomia/validation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { IconInput, PasswordInput } from '@/components/forms/icon-inputs';
import { useApiForm } from './use-api-form';

/** `alternative` (e.g. the Google button) shows above the form, not during the two-step code step. */
export function LoginForm({ next, alternative }: { next: string | null; alternative?: React.ReactNode }) {
  const t = useTranslations('auth');
  const { form, formError, handle } = useApiForm(loginSchema, { defaultValues: { email: '', password: '' } });
  const [unverified, setUnverified] = useState(false);
  const [challenge, setChallenge] = useState<string | null>(null);
  const { errors, isSubmitting } = form.formState;

  // After "Sign in with Google" on an account with two-step verification, the API returns here
  // with the challenge in the URL fragment (never sent to a server). Take it and clear the URL.
  useEffect(() => {
    const m = /(?:^#|&)mfa=([^&]+)/.exec(window.location.hash);
    if (!m) return;
    setChallenge(decodeURIComponent(m[1]!));
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);

  const onSubmit = handle(async (values) => {
    setUnverified(false);
    let res: { data: { mfaRequired?: boolean; challengeToken?: string } };
    try {
      res = await api('/auth/login', { method: 'POST', body: values, noRefresh: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') setUnverified(true);
      throw err;
    }
    if (res.data.mfaRequired && res.data.challengeToken) {
      setChallenge(res.data.challengeToken);
      return;
    }
    await afterLogin(next);
  });

  if (challenge) return <MfaStep challengeToken={challenge} next={next} onRestart={() => setChallenge(null)} />;

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      {alternative}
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
        <IconInput icon={Mail} type="email" autoComplete="email" placeholder="ornek@eposta.com" {...form.register('email')} />
      </Field>
      <Field id="password" label={t('password')} error={errors.password?.message}>
        <PasswordInput icon={Lock} autoComplete="current-password" {...form.register('password')} />
      </Field>
      <div className="flex justify-end text-sm">
        <Link href="/sifremi-unuttum" className="inline-flex items-center gap-1.5 text-muted underline-offset-4 hover:underline">
          <KeyRound className="size-3.5" aria-hidden />
          {t('forgotLink')}
        </Link>
      </div>
      <Button type="submit" size="lg" loading={isSubmitting}>
        <LogIn className="size-4" aria-hidden />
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

async function afterLogin(next: string | null) {
  const me = await api<{ data: MeDto }>('/me');
  window.location.assign(next ?? (me.data.isStaff ? '/yonetim' : '/hesabim'));
}

/** Second step: 6-digit authenticator code, or a one-time recovery code. */
function MfaStep({ challengeToken, next, onRestart }: { challengeToken: string; next: string | null; onRestart: () => void }) {
  const [useRecovery, setUseRecovery] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api('/auth/login/mfa', {
        method: 'POST',
        noRefresh: true,
        body: useRecovery ? { challengeToken, recoveryCode: value } : { challengeToken, code: value },
      });
      await afterLogin(next);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setExpired(true);
      setError(errorMessage(err));
      setValue('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <div>
        <h2 className="text-xl font-medium">İki adımlı doğrulama</h2>
        <p className="mt-1 text-sm text-muted">
          {useRecovery
            ? 'Hesabınızı açarken kaydettiğiniz kurtarma kodlarından birini girin. Her kod yalnızca bir kez kullanılabilir.'
            : 'Doğrulama uygulamanızda (Google Authenticator, Microsoft Authenticator vb.) görünen 6 haneli kodu girin.'}
        </p>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {expired ? (
        <Button type="button" size="lg" onClick={onRestart}>
          Yeniden giriş yap
        </Button>
      ) : (
        <>
          <Field id="mfa-code" label={useRecovery ? 'Kurtarma kodu' : 'Doğrulama kodu'}>
            <IconInput
              icon={KeyRound}
              autoFocus
              autoComplete="one-time-code"
              inputMode={useRecovery ? 'text' : 'numeric'}
              maxLength={useRecovery ? 11 : 7}
              placeholder={useRecovery ? 'xxxxx-xxxxx' : '123456'}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </Field>
          <Button type="submit" size="lg" loading={busy} disabled={!value.trim()}>
            Doğrula ve giriş yap
          </Button>
          <button
            type="button"
            className="text-sm text-muted underline-offset-4 hover:underline"
            onClick={() => {
              setUseRecovery((v) => !v);
              setValue('');
              setError(null);
            }}
          >
            {useRecovery ? 'Doğrulama uygulamasındaki kodu kullan' : 'Telefonuma erişemiyorum — kurtarma kodu kullan'}
          </button>
        </>
      )}
    </form>
  );
}
