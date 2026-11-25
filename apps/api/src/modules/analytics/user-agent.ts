/**
 * Coarse user-agent classification. Only the families are stored, never the raw string,
 * to keep analytics data minimal and non-fingerprintable.
 */
export interface UaInfo {
  device: 'DESKTOP' | 'MOBILE' | 'TABLET' | 'BOT' | 'UNKNOWN';
  browser: string | null;
  os: string | null;
}

export function parseUserAgent(ua: string | undefined): UaInfo {
  if (!ua) return { device: 'UNKNOWN', browser: null, os: null };
  if (/bot|crawler|spider|crawling|headless|lighthouse|preview/i.test(ua)) return { device: 'BOT', browser: null, os: null };

  const os = /Windows/.test(ua)
    ? 'Windows'
    : /iPhone|iPad|iPod/.test(ua)
      ? 'iOS'
      : /Mac OS X/.test(ua)
        ? 'macOS'
        : /Android/.test(ua)
          ? 'Android'
          : /Linux/.test(ua)
            ? 'Linux'
            : null;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /SamsungBrowser\//.test(ua)
        ? 'Samsung Internet'
        : /Firefox\//.test(ua)
          ? 'Firefox'
          : /Chrome\//.test(ua)
            ? 'Chrome'
            : /Safari\//.test(ua)
              ? 'Safari'
              : null;
  const device = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'TABLET' : /Mobi|iPhone|Android/.test(ua) ? 'MOBILE' : 'DESKTOP';
  return { device, browser, os };
}

/** Host of an external referrer; internal navigation and invalid values yield null. */
export function referrerHost(referrer: string | undefined, ownHosts: string[]): string | null {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, '');
    return ownHosts.includes(host) ? null : host.slice(0, 255);
  } catch {
    return null;
  }
}
