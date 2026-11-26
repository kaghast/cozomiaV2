import { type MailMessage } from '../../common/mail/mail.service.js';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const when = (d: Date) => new Intl.DateTimeFormat('tr-TR', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(d);

function layout(title: string, paragraphs: string[], link: { href: string; label: string }): { html: string; text: string } {
  const html = `<!doctype html><html lang="tr"><body style="margin:0;background:#f6f6f4;font-family:Arial,Helvetica,sans-serif;color:#1c1c1c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:8px;padding:32px"><tr><td>
<p style="font-size:20px;font-weight:bold;margin:0 0 24px">Cozomia</p><h1 style="font-size:22px;margin:0 0 16px">${esc(title)}</h1>
${paragraphs.map((p) => `<p style="white-space:pre-line">${esc(p)}</p>`).join('')}
<p style="margin:24px 0"><a href="${esc(link.href)}" style="background:#1c1c1c;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${esc(link.label)}</a></p>
<p style="font-size:12px;color:#777;margin-top:32px">Bu e-postayı kayıtlı olduğunuz program nedeniyle aldınız.</p></td></tr></table></td></tr></table></body></html>`;
  return { html, text: `${title}\n\n${paragraphs.join('\n\n')}\n\n${link.label}: ${link.href}` };
}

export function sessionReminderMail(to: string, s: { title: string; program: string; startsAt: Date }, hours: 24 | 1, link: string): MailMessage {
  const title = hours === 24 ? `Yarın canlı dersiniz var: ${s.title}` : `Canlı dersiniz 1 saat sonra: ${s.title}`;
  return { to, subject: title, ...layout(title, [`${s.program}`, `Başlangıç: ${when(s.startsAt)}`, 'Katılım bağlantısı ders başlamadan 30 dakika önce takviminizde görünür.'], { href: link, label: 'Takvimim' }) };
}

export function sessionChangedMail(to: string, s: { title: string; program: string; startsAt: Date; previousStartsAt: Date }, link: string): MailMessage {
  const title = `Ders saati değişti: ${s.title}`;
  return { to, subject: title, ...layout(title, [`${s.program}`, `Eski: ${when(s.previousStartsAt)}`, `Yeni: ${when(s.startsAt)}`], { href: link, label: 'Takvimim' }) };
}

export function sessionCancelledMail(to: string, s: { title: string; program: string; startsAt: Date; reason: string }, link: string): MailMessage {
  const title = `Ders iptal edildi: ${s.title}`;
  return { to, subject: title, ...layout(title, [`${s.program}`, `Planlanan: ${when(s.startsAt)}`, `Neden: ${s.reason}`], { href: link, label: 'Takvimim' }) };
}

export function announcementMail(to: string, a: { title: string; body: string; program: string }, link: string): MailMessage {
  return { to, subject: `${a.program}: ${a.title}`, ...layout(a.title, [a.program, a.body], { href: link, label: 'Eğitimlerim' }) };
}

export function certificateMail(to: string, name: string, program: string, link: string, verifyUrl: string): MailMessage {
  const title = `Sertifikanız hazır: ${program}`;
  return { to, subject: title, ...layout(title, [`Tebrikler ${name}!`, `${program} programını tamamladınız. Sertifikanızı Eğitimlerim sayfasından PDF olarak indirebilirsiniz.`, `Doğrulama adresi: ${verifyUrl}`], { href: link, label: 'Eğitimlerim' }) };
}

export function gradedMail(to: string, a: { title: string; program: string; status: 'GRADED' | 'RETURNED'; score: number | null; maxScore: number }, link: string): MailMessage {
  const title = a.status === 'RETURNED' ? `Ödeviniz düzeltme için geri gönderildi: ${a.title}` : `Ödeviniz notlandı: ${a.title}`;
  return { to, subject: title, ...layout(title, [a.program, a.status === 'GRADED' && a.score !== null ? `Puanınız: ${a.score} / ${a.maxScore}` : 'Eğitmeninizin geri bildirimini okuyup yeniden teslim edebilirsiniz.'], { href: link, label: 'Ödevi aç' }) };
}
