import { type Order, type OrderItem } from '@cozomia/database';
import { mailShell } from '../../common/mail/layout.js';
import { type MailMessage } from '../../common/mail/mail.service.js';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const tl = (minor: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(minor / 100);

/** Payment confirmation (Phase 5 moves templates to the database). */
/** `gifts`: programmes granted with this order (ADR-041), listed under the items. */
export function orderPaidMail(to: string, firstName: string, order: Order & { items: OrderItem[] }, link: string, gifts: string[] = []): MailMessage {
  const title = `Siparişiniz onaylandı — ${order.number}`;
  const rows = order.items.map((i) => `<tr><td style="padding:6px 0">${esc(i.nameSnapshot)}</td><td style="padding:6px 0;text-align:right">${tl(i.totalMinor)}</td></tr>`).join('');
  const html = mailShell(
    title,
    `<p>Merhaba ${esc(firstName)},</p><p>Ödemeniz alındı ve kaydınız oluşturuldu.</p>
<table role="presentation" width="100%" style="border-top:1px solid #ddd;margin:16px 0">${rows}
<tr><td style="padding:8px 0;border-top:1px solid #ddd"><strong>Toplam (KDV dahil)</strong></td><td style="padding:8px 0;border-top:1px solid #ddd;text-align:right"><strong>${tl(order.totalMinor)}</strong></td></tr></table>
${gifts.length ? `<p style="background:#fbeceb;border-radius:6px;padding:12px 16px;color:#8f221d"><strong>Hediye:</strong> ${gifts.map(esc).join(', ')} — ömür boyu erişimle hesabınıza tanımlandı. Eğitimlerim sayfasından başlayabilirsiniz.</p>` : ''}
<p><a href="${esc(link)}" style="background:#1c1c1c;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">Siparişlerim</a></p>
`,
    'Bu e-postayı Cozomia’daki siparişiniz nedeniyle aldınız. Faturanız ayrıca iletilecektir.',
  );
  const text = `Merhaba ${firstName},\n\nÖdemeniz alındı (${order.number}).\n${order.items.map((i) => `- ${i.nameSnapshot}: ${tl(i.totalMinor)}`).join('\n')}\nToplam: ${tl(order.totalMinor)}${gifts.length ? `\n\nHediye: ${gifts.join(', ')} — ömür boyu erişimle hesabınıza tanımlandı.` : ''}\n\nSiparişleriniz: ${link}`;
  return { to, subject: title, html, text };
}
