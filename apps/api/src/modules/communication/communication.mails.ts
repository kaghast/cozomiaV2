import { type MailMessage } from '../../common/mail/mail.service.js';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A support reply (or an assignment notice for staff). Chat text is escaped and shown as plain text. */
export function chatReplyMail(to: string, agent: string, body: string, link: string, title = `${agent} mesajınızı yanıtladı`): MailMessage {
  const html = `<!doctype html><html lang="tr"><body style="margin:0;background:#f9f9f9;font-family:Arial,Helvetica,sans-serif;color:#2c2c2c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;padding:32px"><tr><td>
<p style="font-size:20px;font-weight:bold;margin:0 0 24px">Cozomia</p><h1 style="font-size:22px;margin:0 0 16px">${esc(title)}</h1>
<p style="white-space:pre-line;border-left:3px solid #b22b25;padding-left:12px">${esc(body.slice(0, 1500))}</p>
<p style="margin:24px 0"><a href="${esc(link)}" style="background:#b22b25;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;display:inline-block">Görüşmeye dön</a></p>
<p style="font-size:12px;color:#777;margin-top:32px">Bu e-postayı canlı destek görüşmeniz nedeniyle aldınız.</p></td></tr></table></td></tr></table></body></html>`;
  return { to, subject: title, html, text: `${title}\n\n${body}\n\nGörüşmeye dön: ${link}` };
}
