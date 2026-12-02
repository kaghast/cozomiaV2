import { type MailMessage } from './mail.service.js';

/**
 * Phase 0 transactional templates (Turkish). Phase 5 moves templates to the database
 * (notification_templates) with an admin editor; these remain as fallbacks.
 */

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const ACCOUNT_FOOTER = 'Bu e-postayı Cozomia hesabınızla ilgili bir işlem nedeniyle aldınız.';

function layout(title: string, bodyHtml: string, footer = ACCOUNT_FOOTER): string {
  return `<!doctype html><html lang="tr"><body style="margin:0;background:#f6f6f4;font-family:Arial,Helvetica,sans-serif;color:#1c1c1c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:8px;padding:32px">
<tr><td><p style="font-size:20px;font-weight:bold;margin:0 0 24px">Cozomia</p>
<h1 style="font-size:22px;margin:0 0 16px">${escapeHtml(title)}</h1>${bodyHtml}
<p style="font-size:12px;color:#777;margin-top:32px">${escapeHtml(footer)}</p>
</td></tr></table></td></tr></table></body></html>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:24px 0"><a href="${escapeHtml(href)}" style="background:#1c1c1c;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${escapeHtml(label)}</a></p>
<p style="font-size:13px;color:#555">Bağlantı çalışmazsa bu adresi tarayıcınıza yapıştırın:<br>${escapeHtml(href)}</p>`;
}

export function verifyEmailMail(to: string, firstName: string, link: string): MailMessage {
  const title = 'E-posta adresinizi doğrulayın';
  return {
    to,
    subject: title,
    html: layout(
      title,
      `<p>Merhaba ${escapeHtml(firstName)},</p><p>Hesabınızı etkinleştirmek için e-posta adresinizi doğrulayın. Bağlantı 24 saat geçerlidir.</p>${button(link, 'E-postamı doğrula')}`,
    ),
    text: `Merhaba ${firstName},\n\nHesabınızı etkinleştirmek için: ${link}\n\nBağlantı 24 saat geçerlidir.`,
  };
}

export function passwordResetMail(to: string, link: string): MailMessage {
  const title = 'Şifre sıfırlama';
  return {
    to,
    subject: title,
    html: layout(
      title,
      `<p>Şifrenizi sıfırlamak için aşağıdaki bağlantıyı kullanın. Bağlantı 30 dakika geçerlidir.</p>${button(link, 'Şifremi sıfırla')}<p>Bu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz.</p>`,
    ),
    text: `Şifrenizi sıfırlamak için: ${link}\n\nBağlantı 30 dakika geçerlidir. Bu isteği siz yapmadıysanız yok sayın.`,
  };
}

export function accountExistsMail(to: string, loginLink: string, resetLink: string): MailMessage {
  const title = 'Bu e-posta ile zaten bir hesabınız var';
  return {
    to,
    subject: title,
    html: layout(
      title,
      `<p>Bu e-posta adresiyle yeni bir kayıt denemesi yapıldı, ancak zaten bir Cozomia hesabınız bulunuyor.</p>${button(loginLink, 'Giriş yap')}<p>Şifrenizi hatırlamıyorsanız <a href="${escapeHtml(resetLink)}">şifrenizi sıfırlayabilirsiniz</a>.</p>`,
    ),
    text: `Bu e-posta adresiyle zaten bir hesabınız var.\nGiriş: ${loginLink}\nŞifre sıfırlama: ${resetLink}`,
  };
}

export function mfaChangedMail(to: string, enabled: boolean): MailMessage {
  const title = enabled ? 'İki adımlı doğrulama açıldı' : 'İki adımlı doğrulama kapatıldı';
  const body = enabled
    ? 'Hesabınızda iki adımlı doğrulama açıldı; girişlerde artık doğrulama uygulamanızdaki kod da istenecek. Diğer cihazlardaki oturumlar kapatıldı.'
    : 'Hesabınızda iki adımlı doğrulama kapatıldı.';
  return {
    to,
    subject: title,
    html: layout(title, `<p>${body}</p><p>Bu işlemi siz yapmadıysanız hemen şifrenizi değiştirin ve bizimle iletişime geçin.</p>`),
    text: `${body} Bu işlemi siz yapmadıysanız hemen şifrenizi değiştirin.`,
  };
}

export function passwordChangedMail(to: string): MailMessage {
  const title = 'Şifreniz değiştirildi';
  return {
    to,
    subject: title,
    html: layout(
      title,
      `<p>Hesabınızın şifresi değiştirildi ve diğer cihazlardaki oturumlar kapatıldı.</p><p>Bu işlemi siz yapmadıysanız hemen şifre sıfırlama yapın ve bizimle iletişime geçin.</p>`,
    ),
    text: 'Hesabınızın şifresi değiştirildi. Bu işlemi siz yapmadıysanız hemen şifrenizi sıfırlayın.',
  };
}

/** KVKK request answered / export ready (ADR-036). */
export function dataRequestMail(to: string, title: string, body: string, link?: { href: string; label: string }): MailMessage {
  return {
    to,
    subject: title,
    html: layout(title, `<p>${escapeHtml(body).replace(/\n/g, '<br>')}</p>${link ? button(link.href, link.label) : ''}`),
    text: `${body}${link ? `\n\n${link.label}: ${link.href}` : ''}`,
  };
}

/**
 * Welcome for someone who left their e-mail on a site form or in live chat (ADR-056). A reply to
 * their own request: informational only, no offers, so it needs no marketing consent (İYS).
 */
export function welcomeMail(to: string, firstName: string, source: { kind: 'form'; title: string } | { kind: 'chat' }, links: { programs: string; site: string }): MailMessage {
  const title = 'Cozomia’ya hoş geldiniz';
  const got = source.kind === 'form' ? `“${source.title}” formuyla ilettiğiniz bilgiler bize ulaştı.` : 'Canlı destekte bizimle iletişime geçtiğiniz için teşekkür ederiz.';
  const next = source.kind === 'form' ? 'Eğitim danışmanlarımız talebinizi inceleyip en kısa sürede size dönecek.' : 'Görüşmeniz kapandıktan sonra da sorularınızı bu adrese yanıt vererek iletebilirsiniz.';
  const footer = 'Bu e-postayı Cozomia’da bir form ya da canlı destek üzerinden bize e-posta adresinizi ilettiğiniz için aldınız.';
  return {
    to,
    subject: title,
    html: layout(
      title,
      `<p>Merhaba${firstName ? ` ${escapeHtml(firstName)}` : ''},</p><p>${escapeHtml(got)} ${escapeHtml(next)}</p><p>Bu arada eğitim programlarımıza ve yaklaşan dönemlere göz atabilirsiniz.</p>${button(links.programs, 'Eğitimleri incele')}<p>Sevgiyle,<br>Cozomia ekibi</p>`,
      footer,
    ),
    text: `Merhaba${firstName ? ` ${firstName}` : ''},

${got} ${next}

Eğitimlerimiz: ${links.programs}

Sevgiyle,
Cozomia ekibi
${links.site}

${footer}`,
  };
}
