import { getPage, getSite, type NavLink, type NextProgram } from '@/lib/cms';
import { getPrograms } from '@/lib/commerce';
import { DELIVERY_LABEL, KIND_LABEL } from '@/lib/commerce-types';

/**
 * Data for the site chrome (header, mega menu, footer) shared by the public site and the learner
 * portal. Every menu comes from the CMS (Yönetim → Menüler); EDUCATION falls back to the published
 * programmes. Reads no cookies.
 */
export async function getSiteChrome() {
  const [{ settings, navigation }, cookiePolicy, privacyNotice, programs] = await Promise.all([
    getSite(),
    getPage('cerez-politikasi').catch(() => null),
    getPage('kvkk-aydinlatma-metni').catch(() => null),
    getPrograms().catch(() => []),
  ]);
  const education: NavLink[] = navigation.EDUCATION?.length
    ? navigation.EDUCATION
    : programs.map((p) => ({ label: p.title, href: `/egitimler/${p.slug}`, external: false, openInNewTab: false }));
  // Soonest upcoming cohort of a published programme (open for enrolment first) — Eğitimler mega menu.
  const now = Date.now();
  const upcoming = programs
    .flatMap((p) => p.cohorts.filter((c) => c.startsAt && new Date(c.startsAt).getTime() > now).map((c) => ({ p, c })))
    .sort((a, b) => Number(b.c.purchasable) - Number(a.c.purchasable) || new Date(a.c.startsAt!).getTime() - new Date(b.c.startsAt!).getTime())[0];
  const nextProgram: NextProgram | null = upcoming
    ? {
        title: upcoming.p.title,
        slug: upcoming.p.slug,
        summary: upcoming.p.summary,
        kindLabel: KIND_LABEL[upcoming.p.kind],
        deliveryLabel: DELIVERY_LABEL[upcoming.p.delivery],
        startsAt: upcoming.c.startsAt!,
        cohortName: upcoming.c.name,
        seatsLeft: upcoming.c.seatsLeft,
        priceMinor: upcoming.c.price?.amountMinor ?? upcoming.p.fromMinor,
      }
    : null;
  return { settings, navigation, education, nextProgram, cookiePolicy, privacyNotice };
}
