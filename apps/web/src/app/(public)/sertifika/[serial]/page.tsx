import { CheckCircle2, XCircle } from 'lucide-react';
import { type Metadata } from 'next';
import { notFound } from 'next/navigation';
import { API_INTERNAL_URL } from '@/lib/env';

export const metadata: Metadata = { title: 'Sertifika doğrulama', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

interface Verified {
  serial: string;
  recipientName: string;
  programTitle: string;
  hours: number | null;
  issuedAt: string;
  valid: boolean;
  revokedAt: string | null;
}

const fmt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeZone: 'Europe/Istanbul' });

export default async function VerifyPage({ params }: { params: Promise<{ serial: string }> }) {
  const { serial } = await params;
  if (!/^CZ-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(serial)) notFound();
  const res = await fetch(`${API_INTERNAL_URL}/api/v1/public/certificates/${serial}`, { cache: 'no-store' });
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error('Doğrulama servisine ulaşılamadı.');
  const c = ((await res.json()) as { data: Verified }).data;
  return (
    <div className="mx-auto grid max-w-2xl gap-8 px-6 py-16">
      <p className="text-xs uppercase tracking-[0.14em] text-muted">Sertifika doğrulama</p>
      <div role="status" className={`flex items-start gap-4 rounded-lg border p-6 ${c.valid ? 'border-success bg-success-soft' : 'border-danger bg-danger-soft'}`}>
        {c.valid ? <CheckCircle2 className="size-8 shrink-0 text-success" aria-hidden /> : <XCircle className="size-8 shrink-0 text-danger" aria-hidden />}
        <div>
          <h1 className="font-display text-3xl font-medium">{c.valid ? 'Bu sertifika geçerlidir' : 'Bu sertifika iptal edilmiştir'}</h1>
          {!c.valid && c.revokedAt ? <p className="mt-1 text-sm">İptal tarihi: {fmt.format(new Date(c.revokedAt))}</p> : null}
        </div>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        {[
          ['Ad soyad', c.recipientName],
          ['Program', c.programTitle],
          ['Veriliş tarihi', fmt.format(new Date(c.issuedAt))],
          ['Sertifika no', c.serial],
          ...(c.hours ? [['Süre', `${c.hours} saat`]] : []),
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs uppercase tracking-[0.14em] text-muted">{k}</dt>
            <dd className="mt-1 font-medium">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
