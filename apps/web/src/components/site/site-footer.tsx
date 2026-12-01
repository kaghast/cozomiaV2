import { ArrowRight, ArrowUpRight, Mail, MapPin, Phone } from 'lucide-react';
import Link from 'next/link';
import { ConsentSettingsLink } from '@/components/site/consent-banner';
import { PaymentTrustBar } from '@/components/site/payment-trust-bar';
import { Logo } from '@/components/wordmark';
import { type NavLink } from '@/lib/cms';

interface FooterSettings {
  siteName: string;
  tagline?: string | null;
  contactEmail: string;
  contactPhone: string;
  address?: string | null;
  social: Record<string, string>;
}

const SOCIAL_LABELS: Record<string, string> = { instagram: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube', x: 'X' };

function telHref(phone: string) {
  const digits = phone.replace(/[^\d+]/g, '');
  return `tel:${digits.startsWith('0') ? `+90${digits.slice(1)}` : digits}`;
}

function FooterLink({ link }: { link: NavLink }) {
  return (
    <Link href={link.href} target={link.openInNewTab ? '_blank' : undefined} rel={link.external ? 'noopener noreferrer' : undefined}>
      {link.label}
      {link.external ? <ArrowUpRight className="size-3.5 opacity-60" aria-hidden /> : null}
    </Link>
  );
}

/**
 * Site footer (public pages): dark band with the secure-payment strip on top, brand column with
 * shortcuts, CMS menus (Kurumsal = FOOTER menu, Eğitimler = education menu), contact, and a bottom
 * bar with the legal links. Every column disappears when it has no content.
 */
export function SiteFooter({
  settings,
  footerLinks,
  education,
  privacyNoticeHref,
  cookiePolicyHref,
}: {
  settings: FooterSettings;
  footerLinks: NavLink[];
  education: NavLink[];
  privacyNoticeHref: string | null;
  cookiePolicyHref: string | null;
}) {
  const social = Object.entries(settings.social).filter(([, url]) => url);
  const hasContact = Boolean(settings.contactEmail || settings.contactPhone || settings.address || social.length);
  const year = new Date().getFullYear();

  return (
    <footer className="cz-footer">
      <div className="cz-footer__glow" aria-hidden />
      <div className="cz-footer__inner">
        <PaymentTrustBar />

        <div className="cz-footer__main">
          <div className="cz-footer__brand">
            <Link href="/" aria-label={`${settings.siteName} ana sayfa`} className="inline-flex text-white">
              <Logo className="h-[30px] w-auto" />
            </Link>
            {settings.tagline ? <p className="cz-footer__tagline">{settings.tagline}</p> : null}
            <div className="cz-footer__actions">
              <Link href="/egitimler" className="cz-footer__btn cz-footer__btn--primary">
                Eğitimleri keşfet <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link href="/iletisim" className="cz-footer__btn">
                Bize ulaşın
              </Link>
            </div>
          </div>

          {footerLinks.length ? (
            <nav aria-label="Kurumsal" className="cz-footer__col">
              <p className="cz-footer__heading">Kurumsal</p>
              <ul className="cz-footer-links">
                {footerLinks.map((l) => (
                  <li key={l.href + l.label}>
                    <FooterLink link={l} />
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}

          {education.length ? (
            <nav aria-label="Eğitimler" className="cz-footer__col">
              <p className="cz-footer__heading">Eğitimler</p>
              <ul className="cz-footer-links">
                {education.slice(0, 7).map((l) => (
                  <li key={l.href + l.label}>
                    <FooterLink link={l} />
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}

          {hasContact ? (
            <address className="cz-footer__col cz-footer__contact not-italic">
              <p className="cz-footer__heading">İletişim</p>
              <ul className="cz-footer-links">
                {settings.contactEmail ? (
                  <li>
                    <a href={`mailto:${settings.contactEmail}`}>
                      <span className="cz-footer__icon" aria-hidden>
                        <Mail className="size-4" />
                      </span>
                      {settings.contactEmail}
                    </a>
                  </li>
                ) : null}
                {settings.contactPhone ? (
                  <li>
                    <a href={telHref(settings.contactPhone)}>
                      <span className="cz-footer__icon" aria-hidden>
                        <Phone className="size-4" />
                      </span>
                      {settings.contactPhone}
                    </a>
                  </li>
                ) : null}
                {settings.address ? (
                  <li className="cz-footer__address">
                    <span className="cz-footer__icon" aria-hidden>
                      <MapPin className="size-4" />
                    </span>
                    <span>{settings.address}</span>
                  </li>
                ) : null}
              </ul>
              {social.length ? (
                <ul className="cz-footer__social" aria-label="Sosyal medya">
                  {social.map(([k, url]) => (
                    <li key={k}>
                      <a href={url} rel="noopener noreferrer" target="_blank">
                        {SOCIAL_LABELS[k] ?? k}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </address>
          ) : null}
        </div>

        <div className="cz-footer-bottom">
          <span>
            © {year} {settings.siteName}. Tüm hakları saklıdır.
          </span>
          <ul className="cz-footer__legal">
            {privacyNoticeHref ? (
              <li>
                <Link href={privacyNoticeHref}>KVKK aydınlatma metni</Link>
              </li>
            ) : null}
            {cookiePolicyHref ? (
              <li>
                <Link href={cookiePolicyHref}>Çerez politikası</Link>
              </li>
            ) : null}
            <li>
              <ConsentSettingsLink />
            </li>
          </ul>
        </div>
      </div>
      <div className="cz-footer__watermark" aria-hidden>
        <Logo />
      </div>
    </footer>
  );
}

/** Slim footer for the sign-in pages and the learner portal: secure-payment strip + copyright. */
export function CompactFooter({ siteName = 'Cozomia' }: { siteName?: string }) {
  return (
    <footer className="cz-footer cz-footer--compact">
      <div className="cz-footer__inner">
        <PaymentTrustBar />
        <div className="cz-footer-bottom">
          <span>
            © {new Date().getFullYear()} {siteName}. Tüm hakları saklıdır.
          </span>
          <Link href="/">Ana sayfaya dön</Link>
        </div>
      </div>
    </footer>
  );
}
