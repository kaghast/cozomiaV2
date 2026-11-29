import { type Order, type OrderItem } from '@cozomia/database';
import { type MailMessage } from '../../common/mail/mail.service.js';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const tl = (minor: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(minor / 100);

/** Payment confirmation (Phase 5 moves templates to the database). */
/** `gifts`: programmes granted with this order (ADR-041), listed under the items. */
export function orderPaidMail(to: string, firstName: string, order: Order & { items: OrderItem[] }, link: string, gifts: string[] = []): MailMessage {
  const title = `Siparişiniz onaylandı — ${order.number}`;
  const rows = order.items.map((i) => `<tr><td style="padding:6px 0">${esc(i.nameSnapshot)}</td><td style="padding:6px 0;text-align:right">${tl(i.totalMinor)}</td></tr>`).join('');
  const html = `<!doctype html><html lang="tr"><body style="margin:0;background:#f6f6f4;font-family:Arial,Helvetica,sans-serif;color:#1c1c1c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:8px;padding:32px"><tr><td>
<p style="font-size:20px;font-weight:bold;margin:0 0 24px">Cozomia</p>
<h1 style="font-size:22px;margin:0 0 16px">${esc(title)}</h1>
<p>Merhaba ${esc(firstName)},</p><p>Ödemeniz alındı ve kaydınız oluşturuldu.</p>
<table role="presentation" width="100%" style="border-top:1px solid #ddd;margin:16px 0">${rows}
<tr><td style="padding:8px 0;border-top:1px solid #ddd"><strong>Toplam (KDV dahil)</strong></td><td style="padding:8px 0;border-top:1px solid #ddd;text-align:right"><strong>${tl(order.totalMinor)}</strong></td></tr></table>
${gifts.length ? `<p style="background:#fbeceb;border-radius:6px;padding:12px 16px;color:#8f221d"><strong>Hediye:</strong> ${gifts.map(esc).join(', ')} — ömür boyu erişimle hesabınıza tanımlandı. Eğitimlerim sayfasından başlayabilirsiniz.</p>` : ''}
<p><a href="${esc(link)}" style="background:#1c1c1c;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">Siparişlerim</a></p>
<p style="font-size:12px;color:#777;margin-top:32px">Faturanız ayrıca iletilecektir.</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = `Merhaba ${firstName},\n\nÖdemeniz alındı (${order.number}).\n${order.items.map((i) => `- ${i.nameSnapshot}: ${tl(i.totalMinor)}`).join('\n')}\nToplam: ${tl(order.totalMinor)}${gifts.length ? `\n\nHediye: ${gifts.join(', ')} — ömür boyu erişimle hesabınıza tanımlandı.` : ''}\n\nSiparişleriniz: ${link}`;
  return { to, subject: title, html, text };
}
