/**
 * “Güvenli ödeme” strip shown above every footer: iyzico, ETBİS registration, 3D Secure / SSL and
 * the accepted card brands. The logos are static files in `public/logos` (served from our own
 * origin, so the CSP stays `img-src 'self'`). A white card on purpose: the partner logos are made
 * for light backgrounds.
 */
export function PaymentTrustBar({ className = '' }: { className?: string }) {
  return (
    <aside className={`cz-trust ${className}`} aria-label="Güvenli Ödeme Altyapısı">
      <div className="cz-trust__group cz-trust__brand">
        <img src="/logos/iyzico_logo.avif" alt="iyzico ile Öde" width={93} height={32} className="cz-trust__iyzico" loading="lazy" decoding="async" />
        <span className="cz-trust__text">
          <span className="cz-trust__title">Güvenli ödeme</span>
          <span className="cz-trust__subtitle">iyzico güvenli ödeme altyapısı</span>
        </span>
      </div>
      <div className="cz-trust__group cz-trust__security">
        <img src="/logos/etbis.avif" alt="ETBİS’e kayıtlıdır" width={44} height={52} className="cz-trust__etbis" loading="lazy" decoding="async" />
        <img
          src="/logos/3dsecure.avif"
          alt="3D Secure, SSL, Verified by Visa ve Mastercard SecureCode"
          width={171}
          height={26}
          className="cz-trust__secure"
          loading="lazy"
          decoding="async"
        />
      </div>
      <div className="cz-trust__group cz-trust__cards">
        <img src="/logos/visa.svg" alt="Visa" width={67} height={22} className="cz-trust__card" loading="lazy" decoding="async" />
        <img src="/logos/mastercard.svg" alt="Mastercard" width={43} height={34} className="cz-trust__card" loading="lazy" decoding="async" />
      </div>
    </aside>
  );
}
