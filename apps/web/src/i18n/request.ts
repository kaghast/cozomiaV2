import { DEFAULT_LOCALE, DEFAULT_TIMEZONE } from '@cozomia/shared';
import { getRequestConfig } from 'next-intl/server';

/**
 * Turkish-only at launch; no locale prefix in URLs. Adding English = add messages/en.json,
 * switch to next-intl routing with `/en` prefix (ADR-008). UI strings live in messages/*.json.
 */
export default getRequestConfig(async () => ({
  locale: DEFAULT_LOCALE,
  timeZone: DEFAULT_TIMEZONE,
  messages: (await import(`../../messages/${DEFAULT_LOCALE}.json`)).default,
}));
