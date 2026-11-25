'use client';

import { Button } from '@cozomia/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api/client';

export function LogoutButton({ variant = 'ghost' }: { variant?: 'ghost' | 'outline' }) {
  const t = useTranslations('common');
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant={variant}
      size="sm"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await api('/auth/logout', { method: 'POST', body: {}, noRefresh: true });
        } finally {
          // Full navigation so every server component re-renders without the session.
          window.location.assign('/');
        }
      }}
    >
      {t('logout')}
    </Button>
  );
}
