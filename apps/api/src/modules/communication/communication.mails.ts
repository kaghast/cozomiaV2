import { mailShell } from '../../common/mail/layout.js';
import { type MailMessage } from '../../common/mail/mail.service.js';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A support reply (or an assignment notice for staff). Chat text is escaped and shown as plain text. */
export function chatReplyMail(to: string, agent: string, body: string, link: string, title = `${agent} mesajınızı yanıtladı`): MailMessage {
  const html = mailShell(
    title,
    `<p style="white-space:pre-line;border-left:3px solid #b22b25;padding-left:12px">${esc(body.slice(0, 1500))}</p>
<p style="margin:24px 0"><a href="${esc(link)}" style="background:#b22b25;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;display:inline-block">Görüşmeye dön</a></p>`,
    'Bu e-postayı canlı destek görüşmeniz nedeniyle aldınız.',
  );
  return { to, subject: title, html, text: `${title}\n\n${body}\n\nGörüşmeye dön: ${link}` };
}
