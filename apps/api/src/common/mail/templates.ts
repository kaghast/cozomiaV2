import { type MailMessage } from './mail.service.js';

/**
 * Phase 0 transactional templates (Turkish). Phase 5 moves templates to the database
 * (notification_templates) with an admin editor; these remain as fallbacks.
 */

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function layout(title: string, bodyHtml: string): string {
  return `<!doctype html><html lang="tr"><body style="margin:0;background:#f6f6f4;font-family:Arial,Helvetica,sans-serif;color:#1c1c1c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:8px;padding:32px">
<tr><td><p style="font-size:20px;font-weight:bold;margin:0 0 24px">Cozomia</p>
<h1 style="font-size:22px;margin:0 0 16px">${escapeHtml(title)}</h1>${bodyHtml}
<p style="font-size:12px;color:#777;margin-top:32px">Bu e-postayı Cozomia hesabınızla ilgili bir işlem nedeniyle aldınız.</p>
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
