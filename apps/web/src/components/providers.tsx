'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api/errors';

/** sessionStorage key of the last page visited outside the auth pages. */
export const LAST_PAGE_KEY = 'cz_last_page';

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: false,
            // Do not hammer the API on auth/permission/validation errors.
            retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
          },
        },
      }),
  );

  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
  }, []);

  // Remember the last page outside the sign-in/sign-up flow, so “Geri dön” there returns to it.
  const pathname = usePathname();
  useEffect(() => {
    if (!/^\/(giris|kayit|sifremi-unuttum|sifre-sifirla|eposta-dogrula)(\/|$)/.test(pathname)) {
      try {
        sessionStorage.setItem(LAST_PAGE_KEY, pathname + window.location.search);
      } catch {
        /* storage unavailable */
      }
    }
  }, [pathname]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
