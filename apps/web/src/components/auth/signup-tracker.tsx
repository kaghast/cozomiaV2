'use client';

import { useEffect } from 'react';
import { trackConversion } from '@/components/site/consent-events';

/** Records a sign-up conversion, then continues to `to`. */
export function SignupTracker({ to }: { to: string }) {
  useEffect(() => {
    trackConversion('sign_up');
    window.location.replace(to);
  }, [to]);
  return <p className="text-sm text-muted">Hesabınız oluşturuldu, yönlendiriliyorsunuz…</p>;
}
