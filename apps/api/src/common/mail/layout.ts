/**
 * The one e-mail frame (ADR-057). Templates stay pure: they leave two markers that MailService
 * fills at delivery with the brand header (logo) and the footer with the contact channels from
 * Site ayarları, so every e-mail carries them without each template loading settings.
 */

export const MAIL_HEADER = '<!--cz:mail-header-->';
export const MAIL_FOOTER = '<!--cz:mail-footer-->';

export const escapeMailHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/** `note`: why the recipient got this e-mail (small print under the contact block). */
export function mailShell(title: string | null, bodyHtml: string, note: string): string {
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f6f6f4;font-family:Arial,Helvetica,sans-serif;color:#1c1c1c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
<tr><td style="padding:0 8px 20px">${MAIL_HEADER}</td></tr>
<tr><td style="background:#fff;border-radius:12px;padding:32px">
${title ? `<h1 style="font-size:22px;line-height:1.3;margin:0 0 16px">${escapeMailHtml(title)}</h1>` : ''}${bodyHtml}
</td></tr>
<tr><td style="padding:24px 8px 0">${MAIL_FOOTER}
<p style="font-size:11px;line-height:1.5;color:#8a8a8a;margin:16px 0 0">${escapeMailHtml(note)}</p></td></tr>
</table></td></tr></table></body></html>`;
}

export interface MailBrand {
  siteName: string;
  origin: string;
  email: string;
  phone: string;
  address: string;
  social: { label: string; href: string }[];
}

const LOGO_PATH = '/brand/cozomia-logo-email.png';

export function brandHeader(b: MailBrand): string {
  return `<a href="${escapeMailHtml(b.origin)}" style="text-decoration:none"><img src="${escapeMailHtml(b.origin + LOGO_PATH)}" width="160" height="43" alt="${escapeMailHtml(b.siteName)}" style="display:block;border:0;outline:none;height:43px;width:160px"></a>`;
}

export function brandFooter(b: MailBrand): string {
  const link = (href: string, label: string) =>
    `<a href="${escapeMailHtml(href)}" style="color:#b22b25;text-decoration:none">${escapeMailHtml(label)}</a>`;
  const host = b.origin.replace(/^https?:\/\//, '');
  const lines = [
    b.email ? `E-posta: ${link(`mailto:${b.email}`, b.email)}` : null,
    b.phone ? `Telefon: ${link(`tel:${b.phone.replace(/[^\d+]/g, '')}`, b.phone)}` : null,
    b.address ? escapeMailHtml(b.address) : null,
    `Web: ${link(b.origin, host)}`,
  ].filter(Boolean);
  const social = b.social.length
    ? `<p style="margin:10px 0 0">${b.social.map((s) => link(s.href, s.label)).join(' &nbsp;·&nbsp; ')}</p>`
    : '';
  return `<div style="font-size:13px;line-height:1.6;color:#555"><p style="margin:0;font-weight:bold;color:#1c1c1c">${escapeMailHtml(b.siteName)}</p><p style="margin:4px 0 0">${lines.join('<br>')}</p>${social}</div>`;
}

export function brandText(b: MailBrand): string {
  return [
    '—',
    b.siteName,
    b.email ? `E-posta: ${b.email}` : null,
    b.phone ? `Telefon: ${b.phone}` : null,
    b.address || null,
    b.origin,
    ...b.social.map((s) => `${s.label}: ${s.href}`),
  ]
    .filter(Boolean)
    .join('\n');
}
