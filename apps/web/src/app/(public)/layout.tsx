import { Button } from '@cozomia/ui';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Wordmark } from '@/components/wordmark';
import { getMe } from '@/lib/api/server';

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [t, me] = await Promise.all([getTranslations('common'), getMe()]);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Wordmark />
          <nav aria-label="Hesap" className="flex items-center gap-2">
            {me ? (
              <>
                {me.isStaff ? (
                  <Button asChild variant="ghost" size="sm">
                    <Link href="/yonetim">{t('admin')}</Link>
                  </Button>
                ) : null}
                <Button asChild variant="outline" size="sm">
                  <Link href="/hesabim">{t('account')}</Link>
                </Button>
              </>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/giris">{t('login')}</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/kayit">{t('register')}</Link>
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-muted">
          <p>© {new Date().getFullYear()} Cozomia</p>
          <Link href="/kvkk/aydinlatma-metni" className="underline-offset-4 hover:underline">
            KVKK Aydınlatma Metni
          </Link>
        </div>
      </footer>
    </div>
  );
}
