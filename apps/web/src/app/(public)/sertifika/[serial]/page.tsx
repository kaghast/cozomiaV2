import { Award, BadgeCheck, CalendarCheck2, Clock3, Hash, ShieldCheck, ShieldX, UserRound } from 'lucide-react';
import { type Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Logo } from '@/components/wordmark';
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

const FACTS = [
  { Icon: ShieldCheck, title: 'Kayıttan doğrulanır', text: 'Bu sayfadaki bilgiler doğrudan Cozomia sertifika kayıtlarından okunur.' },
  { Icon: Hash, title: 'Tekil sertifika numarası', text: 'Her sertifikanın üzerinde bu sayfaya götüren benzersiz bir numara bulunur.' },
  { Icon: Award, title: 'Tamamlanan programlar', text: 'Sertifikalar yalnızca programı tamamlayan katılımcılara verilir.' },
];

/** Public certificate verification (linked from the QR code / serial on every certificate). */
export default async function VerifyPage({ params }: { params: Promise<{ serial: string }> }) {
  const { serial } = await params;
  if (!/^CZ-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(serial)) notFound();
  const res = await fetch(`${API_INTERNAL_URL}/api/v1/public/certificates/${serial}`, { cache: 'no-store' });
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error('Doğrulama servisine ulaşılamadı.');
  const c = ((await res.json()) as { data: Verified }).data;

  const details = [
    { Icon: CalendarCheck2, label: 'Veriliş tarihi', value: fmt.format(new Date(c.issuedAt)) },
    ...(c.hours ? [{ Icon: Clock3, label: 'Süre', value: `${c.hours} saat` }] : []),
    { Icon: Hash, label: 'Sertifika no', value: c.serial, mono: true },
  ];

  return (
    <section className="cz-verify">
      <div className="mx-auto grid w-full max-w-6xl items-start gap-10 px-6 py-12 md:py-16 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-12">
        <div>
          <p className="cz-label flex items-center gap-2 text-accent">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden /> Sertifika doğrulama
          </p>

          <article className={`cz-verify-card mt-5 ${c.valid ? '' : 'cz-verify-card--revoked'}`} aria-labelledby="verify-title">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <Logo className="h-6 w-auto text-ink" />
              <span role="status" className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ${c.valid ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
                {c.valid ? <BadgeCheck className="size-4" aria-hidden /> : <ShieldX className="size-4" aria-hidden />}
                {c.valid ? 'Doğrulandı' : 'İptal edildi'}
              </span>
            </div>

            <div className="mt-10 grid gap-3 sm:mt-12">
              <h1 id="verify-title" className="font-display text-3xl font-medium leading-tight sm:text-4xl">
                {c.valid ? 'Bu sertifika geçerlidir.' : 'Bu sertifika iptal edilmiştir.'}
              </h1>
              {!c.valid && c.revokedAt ? <p className="text-sm text-danger">İptal tarihi: {fmt.format(new Date(c.revokedAt))}</p> : null}
            </div>

            <div className="mt-8 grid gap-1.5 border-t border-line pt-8">
              <p className="flex items-center gap-2 text-xs uppercase tracking-[0.14em] text-muted">
                <UserRound className="size-3.5" aria-hidden /> Sertifika sahibi
              </p>
              <p className="font-display text-2xl font-medium sm:text-3xl">{c.recipientName}</p>
              <p className="mt-3 text-xs uppercase tracking-[0.14em] text-muted">Program</p>
              <p className="text-lg font-semibold">{c.programTitle}</p>
            </div>

            <dl className="mt-8 grid gap-3 sm:grid-cols-3">
              {details.map(({ Icon, label, value, mono }) => (
                <div key={label} className="rounded-xl border border-white/80 bg-white/70 p-4 shadow-sm">
                  <dt className="flex items-center gap-1.5 text-xs uppercase tracking-[0.12em] text-muted">
                    <Icon className="size-3.5 text-accent" aria-hidden /> {label}
                  </dt>
                  <dd className={`mt-1.5 font-semibold ${mono ? 'font-mono text-sm tracking-wide' : ''}`}>{value}</dd>
                </div>
              ))}
            </dl>

            <div className="cz-verify-seal" aria-hidden>
              <Award className="size-9" />
            </div>
          </article>
        </div>

        <aside aria-label="Sertifika doğrulama hakkında" className="cz-auth-aside lg:mt-10" style={{ minHeight: 0 }}>
          <div className="relative z-10 grid content-start gap-8">
            <div>
              <p className="cz-label text-accent">Cozomia Academy</p>
              <p className="mt-3 font-display text-3xl leading-tight">
                Öğrendikleriniz,
                <br />
                doğrulanabilir.
              </p>
            </div>
            <ul className="grid gap-4">
              {FACTS.map(({ Icon, title, text }) => (
                <li key={title} className="flex gap-3.5">
                  <span className="grid size-11 flex-none place-items-center rounded-xl bg-white/70 text-accent shadow-sm ring-1 ring-white/80 backdrop-blur">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="grid gap-0.5">
                    <span className="text-sm font-semibold">{title}</span>
                    <span className="text-sm text-muted">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
            <Link href="/egitimler" className="inline-flex w-fit items-center gap-1.5 rounded-full bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:bg-accent/90">
              Eğitimleri keşfedin
            </Link>
          </div>
        </aside>
      </div>
    </section>
  );
}
