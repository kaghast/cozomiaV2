import { ArrowRight, Award, BookOpen, Building2, Clock, Headset, MonitorPlay, ShieldCheck, ShoppingBag, Sparkles, Users } from 'lucide-react';
import Link from 'next/link';
import { formatTl } from '@/lib/commerce-types';

export interface CartSuggestion {
  title: string;
  slug: string;
  summary: string | null;
  fromMinor: number | null;
  delivery: 'SYNC' | 'ASYNC' | 'HYBRID';
  durationMinutes: number | null;
}

const DELIVERY: Record<CartSuggestion['delivery'], { label: string; Icon: typeof Users }> = {
  SYNC: { label: 'Canlı dersler', Icon: Users },
  ASYNC: { label: 'Kendi hızında', Icon: MonitorPlay },
  HYBRID: { label: 'Canlı + çevrim içi', Icon: Sparkles },
};

const PERKS = [
  { Icon: ShieldCheck, title: 'Güvenli ödeme', text: 'Kart bilgileriniz iyzico güvencesinde; 3D Secure ile.' },
  { Icon: Award, title: 'Sertifika', text: 'Programı tamamlayanlara doğrulanabilir sertifika.' },
  { Icon: Users, title: 'Küçük gruplar', text: 'Eğitmenle birebir etkileşim, uygulamalı çalışma.' },
  { Icon: Headset, title: 'Yanınızdayız', text: 'Sorularınız için canlı destek ve e-posta.' },
];

/** Empty cart: friendly illustration, the way forward, a few programmes and why people choose us. */
export function EmptyCart({ suggestions }: { suggestions: CartSuggestion[] }) {
  return (
    <div className="grid gap-14">
      <section className="relative overflow-hidden rounded-2xl border border-line bg-surface px-6 py-12 text-center sm:px-12">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-accent-soft opacity-70" />
        <div aria-hidden className="pointer-events-none absolute -bottom-20 -left-10 size-48 rounded-full bg-sunken" />
        <div className="relative mx-auto grid max-w-xl justify-items-center gap-5">
          <span className="relative grid size-20 place-items-center rounded-full bg-accent-soft text-accent">
            <ShoppingBag className="size-9" strokeWidth={1.6} aria-hidden />
            <span className="absolute -right-1 -top-1 grid size-7 place-items-center rounded-full bg-surface text-xs font-semibold text-muted shadow-sm ring-1 ring-line">0</span>
          </span>
          <h2 className="font-display text-2xl sm:text-3xl">Sepetiniz şu an boş</h2>
          <p className="text-muted">
            Henüz bir eğitim eklemediniz. Programlarımıza göz atın; size uygun dönemi seçip birkaç adımda kaydınızı tamamlayabilirsiniz.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/egitimler" className="cz-btn cz-btn--red">
              <BookOpen className="size-4" aria-hidden /> Eğitimleri keşfet
            </Link>
            <Link href="/iletisim" className="cz-btn cz-btn--ghost">
              <Building2 className="size-4" aria-hidden /> Kurumsal eğitim talebi
            </Link>
          </div>
        </div>
      </section>

      {suggestions.length ? (
        <section aria-labelledby="oneriler" className="grid gap-5">
          <div className="flex items-end justify-between gap-4">
            <h2 id="oneriler" className="font-display text-xl sm:text-2xl">
              Öne çıkan eğitimler
            </h2>
            <Link href="/egitimler" className="inline-flex items-center gap-1 text-sm font-medium text-ink hover:text-accent">
              Tümü <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          <ul className="grid gap-4 md:grid-cols-3">
            {suggestions.map((p) => {
              const d = DELIVERY[p.delivery];
              return (
                <li key={p.slug}>
                  <Link
                    href={`/egitimler/${p.slug}`}
                    className="group flex h-full flex-col gap-4 rounded-xl border border-line bg-surface p-5 transition hover:-translate-y-0.5 hover:border-line-strong hover:shadow-md"
                  >
                    <span className="grid size-11 place-items-center rounded-lg bg-sunken text-accent">
                      <BookOpen className="size-5" aria-hidden />
                    </span>
                    <span className="grid gap-1.5">
                      <span className="font-display text-lg leading-snug">{p.title}</span>
                      {p.summary ? <span className="line-clamp-2 text-sm text-muted">{p.summary}</span> : null}
                    </span>
                    <span className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <d.Icon className="size-3.5" aria-hidden /> {d.label}
                      </span>
                      {p.durationMinutes ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="size-3.5" aria-hidden /> {Math.round(p.durationMinutes / 60)} saat
                        </span>
                      ) : null}
                    </span>
                    <span className="flex items-center justify-between border-t border-line pt-3 text-sm">
                      <span className="font-semibold tabular-nums">{p.fromMinor != null ? `${formatTl(p.fromMinor)}’den` : 'Fiyat için inceleyin'}</span>
                      <ArrowRight className="size-4 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-label="Neden Cozomia" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PERKS.map(({ Icon, title, text }) => (
          <div key={title} className="flex gap-3 rounded-xl bg-sunken/60 p-4">
            <span className="grid size-10 flex-none place-items-center rounded-lg bg-surface text-accent ring-1 ring-line">
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="grid gap-0.5">
              <span className="text-sm font-semibold">{title}</span>
              <span className="text-xs leading-relaxed text-muted">{text}</span>
            </span>
          </div>
        ))}
      </section>
    </div>
  );
}
