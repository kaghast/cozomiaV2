import { API_PUBLIC_URL } from '@/lib/env';

/**
 * "Sign in with Google" (ADR-053): a plain link — the browser goes to the API, which sends it to
 * Google and back. The same button signs up new users. Styled per Google's branding guidelines
 * (white button, the multi-colour "G").
 */
export function GoogleButton({ next, label }: { next?: string | null; label: string }) {
  const href = `${API_PUBLIC_URL}/api/v1/auth/oauth/google${next ? `?next=${encodeURIComponent(next)}` : ''}`;
  return (
    <a
      href={href}
      className="inline-flex h-12 w-full items-center justify-center gap-3 rounded-md border border-line bg-white px-4 text-[15px] font-medium text-[#1f1f1f] transition-colors hover:bg-[#f7f8f8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
      {label}
    </a>
  );
}

/** "veya" divider between the Google button and the e-mail form. */
export function OrDivider() {
  return (
    <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-muted" role="separator">
      <span className="h-px flex-1 bg-line" />
      veya
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}
