'use client';

import { Alert, Button, Spinner } from '@cozomia/ui';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

/**
 * Verification is a POST made by this page (not a GET link to the API) so that mail
 * scanners pre-fetching links cannot consume the single-use token.
 */
export function VerifyEmail({ token }: { token: string }) {
  const t = useTranslations('auth');
  const [state, setState] = useState<{ status: 'pending' | 'ok' | 'error'; message?: string }>({
    status: 'pending',
  });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api('/auth/verify-email', { method: 'POST', body: { token }, noRefresh: true })
      .then(() => setState({ status: 'ok' }))
      .catch((err: unknown) => setState({ status: 'error', message: errorMessage(err) }));
  }, [token]);

  if (state.status === 'pending') {
    return (
      <p className="flex items-center gap-3 text-muted" role="status">
        <Spinner className="size-5" /> {t('verifying')}
      </p>
    );
  }
  if (state.status === 'error') return <Alert tone="danger">{state.message}</Alert>;
  return (
    <div className="grid gap-6">
      <Alert tone="success">{t('verified')}</Alert>
      <Button asChild size="lg">
        <Link href="/giris">{t('loginTitle')}</Link>
      </Button>
    </div>
  );
}
