'use client';

import { Alert, Button } from '@cozomia/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

export function ResendVerification({ email }: { email: string }) {
  const t = useTranslations('auth');
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');
  return (
    <div className="grid gap-4">
      {state === 'sent' ? <Alert tone="success">{t('resent')}</Alert> : null}
      {state === 'error' ? <Alert tone="danger">{error}</Alert> : null}
      <Button
        variant="outline"
        loading={state === 'busy'}
        disabled={state === 'sent'}
        onClick={async () => {
          setState('busy');
          try {
            await api('/auth/verify-email/resend', { method: 'POST', body: { email }, noRefresh: true });
            setState('sent');
          } catch (err) {
            setError(errorMessage(err));
            setState('error');
          }
        }}
      >
        {t('resend')}
      </Button>
    </div>
  );
}
