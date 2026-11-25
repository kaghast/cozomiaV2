export const DEFAULT_LOCALE = 'tr' as const;
export const SUPPORTED_LOCALES = ['tr', 'en'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_CURRENCY = 'TRY' as const;
export const DEFAULT_TIMEZONE = 'Europe/Istanbul' as const;

/** Cookie names shared by API (sets them) and web (forwards them). */
export const COOKIES = {
  access: 'cz_at',
  refresh: 'cz_rt',
  csrf: 'cz_csrf',
} as const;

export const CSRF_HEADER = 'x-csrf-token';
export const CLIENT_HEADER = 'x-client';

export const PASSWORD_MIN_LENGTH = 10;
