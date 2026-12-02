import { Alert, Button } from '@cozomia/ui';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AdminNav, type NavItem } from '@/components/admin/admin-nav';
import { GlobalSearch } from '@/components/admin/global-search';
import { LogoutButton } from '@/components/logout-button';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { Wordmark } from '@/components/wordmark';
import { can, getMe } from '@/lib/api/server';

/**
 * Admin shell. Navigation lists only modules that exist AND that the user may use; the API
 * enforces the same permissions independently (hiding links is not the security boundary).
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/giris?next=/yonetim');
  const t = await getTranslations();

  if (!me.isStaff) {
    return (
      <main id="main" className="mx-auto max-w-lg px-6 py-24">
        <Alert tone="danger" title="403">
          Bu alana erişim yetkiniz yok.
        </Alert>
        <Button asChild variant="outline" className="mt-6">
          <Link href="/hesabim">{t('common.account')}</Link>
        </Button>
      </main>
    );
  }

  // Staff without two-step verification set it up first (the API refuses admin routes too — ADR-036).
  if (me.mfaSetupRequired) redirect('/hesabim/guvenlik?gerekli=1');

  const items: NavItem[] = [
    { href: '/yonetim', label: t('admin.nav.overview'), group: null, show: true },
    { href: '/yonetim/sayfalar', label: 'Sayfalar', group: 'İçerik', show: can(me, 'content.read') },
    { href: '/yonetim/koleksiyonlar', label: 'Koleksiyonlar', group: 'İçerik', show: can(me, 'content.read') },
    { href: '/yonetim/koleksiyonlar/labs_project', label: 'Labs projeleri', group: 'İçerik', show: can(me, 'content.read') },
    { href: '/yonetim/medya', label: 'Medya', group: 'İçerik', show: can(me, 'content.read') },
    { href: '/yonetim/menuler', label: 'Menüler', group: 'İçerik', show: can(me, 'content.read') },
    { href: '/yonetim/yonlendirmeler', label: 'Yönlendirmeler', group: 'İçerik', show: can(me, 'seo.manage') },
    { href: '/yonetim/site-ayarlari', label: 'Site ayarları', group: 'İçerik', show: can(me, 'content.read') },
    { href: '/yonetim/gelen-kutusu', label: 'Gelen kutusu', group: 'İletişim', show: can(me, 'chat.handle') || can(me, 'whatsapp.handle') },
    { href: '/yonetim/gelen-kutusu/ayarlar', label: 'İletişim ayarları', group: 'İletişim', show: can(me, 'chat.manage') || can(me, 'whatsapp.manage') },
    { href: '/yonetim/kisiler', label: 'Kişiler', group: 'CRM', show: can(me, 'crm.read') },
    { href: '/yonetim/kurumlar', label: 'Kurumlar', group: 'CRM', show: can(me, 'crm.read') },
    { href: '/yonetim/firsatlar', label: 'Fırsatlar', group: 'CRM', show: can(me, 'crm.read') },
    { href: '/yonetim/gorevler', label: 'Görevler', group: 'CRM', show: can(me, 'crm.read') },
    { href: '/yonetim/etkinlikler', label: 'Etkinlik akışı', group: 'CRM', show: can(me, 'crm.read') },
    { href: '/yonetim/formlar', label: 'Form gönderimleri', group: 'CRM', show: can(me, 'crm.read') },
    { href: '/yonetim/egitim', label: 'Eğitim yönetimi', group: 'Eğitim', show: can(me, 'lms.manage') || can(me, 'lms.teach') },
    { href: '/yonetim/egitim/sinav-sablonlari', label: 'Sınav şablonları', group: 'Eğitim', show: can(me, 'assessments.manage') || can(me, 'lms.manage') || can(me, 'lms.teach') },
    { href: '/yonetim/programlar', label: 'Programlar', group: 'Satış', show: can(me, 'catalog.read') },
    { href: '/yonetim/fiyatlandirma', label: 'Fiyatlandırma', group: 'Satış', show: can(me, 'catalog.read') },
    { href: '/yonetim/kuponlar', label: 'Kuponlar', group: 'Satış', show: can(me, 'catalog.read') },
    { href: '/yonetim/siparisler', label: 'Siparişler', group: 'Satış', show: can(me, 'orders.read') },
    { href: '/yonetim/yarim-kalan-odemeler', label: 'Yarım kalan ödemeler', group: 'Satış', show: can(me, 'orders.read') },
    { href: '/yonetim/gelir', label: 'Gelir raporu', group: 'Satış', show: can(me, 'payments.read') },
    { href: '/yonetim/canli', label: 'Canlı ziyaretçiler', group: 'Analitik', show: can(me, 'analytics.read') },
    { href: '/yonetim/analitik', label: 'Web analitiği', group: 'Analitik', show: can(me, 'analytics.read') },
    { href: '/yonetim/reklam-trafigi', label: 'Reklam trafiği', group: 'Analitik', show: can(me, 'analytics.read') },
    { href: '/yonetim/kullanicilar', label: t('admin.nav.users'), group: t('admin.nav.groupSystem'), show: can(me, 'users.read') },
    { href: '/yonetim/roller', label: t('admin.nav.roles'), group: t('admin.nav.groupSystem'), show: can(me, 'users.read') },
    { href: '/yonetim/kvkk', label: 'KVKK başvuruları', group: t('admin.nav.groupSystem'), show: can(me, 'privacy.manage') },
    { href: '/yonetim/denetim-kayitlari', label: t('admin.nav.audit'), group: t('admin.nav.groupSystem'), show: can(me, 'audit.read') },
    { href: '/yonetim/arka-plan-isleri', label: t('admin.nav.jobs'), group: t('admin.nav.groupSystem'), show: can(me, 'jobs.manage') },
  ];

  return (
    <div className="grid min-h-dvh md:grid-cols-[248px_1fr]">
      <aside className="border-b border-line bg-surface md:border-b-0 md:border-r">
        <div className="flex h-16 items-center justify-between px-5">
          <Wordmark href="/yonetim" />
        </div>
        <AdminNav items={items.filter((i) => i.show)} />
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="flex h-16 items-center justify-end gap-3 border-b border-line px-6">
          <div className="mr-auto flex-1">
            <GlobalSearch />
          </div>
          <NotificationBell />
          <Button asChild variant="ghost" size="sm">
            <Link href="/">{t('common.backToSite')}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/hesabim">
              {me.firstName} {me.lastName}
            </Link>
          </Button>
          <LogoutButton variant="outline" />
        </header>
        <main id="main" className="flex-1 px-6 py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
