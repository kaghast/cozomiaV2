'use client';

import { ArrowLeft, Award, CalendarDays, GraduationCap, House, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LAST_PAGE_KEY } from '@/components/providers';
import { Wordmark } from '@/components/wordmark';

/**
 * Header of the sign-in / sign-up pages: logo, a way back (the last page visited on this site in
 * this tab, otherwise the home page) and a shortcut to the other form.
 */
export function AuthTopBar() {
  const router = useRouter();
  const pathname = usePathname();
  const onLogin = pathname.startsWith('/giris');
  const back = () => {
    // The last page visited outside the sign-in flow in this tab (see Providers); otherwise home.
    let target = '/';
    try {
      const last = sessionStorage.getItem(LAST_PAGE_KEY);
      if (last && last.startsWith('/') && !last.startsWith('//')) target = last;
    } catch {
      /* storage unavailable */
    }
    router.push(target);
  };
  return (
    <header className="cz-glass sticky top-0 z-40">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-6">
        <div className="flex items-center gap-2">
          <button type="button" onClick={back} className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-ink hover:bg-white/60">
            <ArrowLeft className="size-4" aria-hidden /> <span>Geri dön</span>
          </button>
          <span className="hidden h-5 w-px bg-line sm:block" aria-hidden />
          <span className="hidden sm:block">
            <Wordmark />
          </span>
        </div>
        <nav aria-label="Hesap" className="flex items-center gap-1">
          <Link href="/" className="hidden items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-ink hover:bg-white/60 sm:inline-flex">
            <House className="size-4" aria-hidden /> Ana sayfa
          </Link>
          {onLogin ? (
            <Link href="/kayit" className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-2 text-sm font-semibold text-white hover:bg-accent/90">
              <UserPlus className="size-4" aria-hidden /> Kayıt ol
            </Link>
          ) : (
            <Link href="/giris" className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white/60 px-3.5 py-2 text-sm font-semibold text-ink hover:bg-white">
              <LogIn className="size-4" aria-hidden /> Giriş yap
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

const PERKS = [
  { Icon: GraduationCap, title: 'Eğitimleriniz tek yerde', text: 'Dersler, materyaller ve ilerlemeniz Hesabım’da.' },
  { Icon: CalendarDays, title: 'Canlı ders takvimi', text: 'Oturumlar ve hatırlatmalar takviminizde.' },
  { Icon: Award, title: 'Doğrulanabilir sertifikalar', text: 'Tamamladığınız programların sertifikaları.' },
  { Icon: ShieldCheck, title: 'Güvenli hesap', text: 'Şifreli bağlantı, KVKK’ya uygun veri işleme.' },
];

/** Side panel next to the forms (desktop): what an account gives you. */
export function AuthAside() {
  return (
    <aside aria-label="Hesap avantajları" className="cz-auth-aside hidden lg:flex">
      <div className="relative z-10 grid content-start gap-8">
        <div>
          <p className="cz-label text-accent">Cozomia Academy</p>
          <p className="mt-3 font-display text-3xl leading-tight">
            Öğrenmeye
            <br />
            kaldığınız yerden devam edin.
          </p>
        </div>
        <ul className="grid gap-4">
          {PERKS.map(({ Icon, title, text }) => (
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
      </div>
    </aside>
  );
}
