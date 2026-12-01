import { Mail, Phone, Sparkles } from 'lucide-react';

/** Thin strip above the header: slogan on the left, corporate e-mail and phone on the right (Yönetim → Site ayarları). */
export function TopBar({ text, email, phone }: { text: string; email: string; phone: string }) {
  if (!text && !email && !phone) return null;
  const tel = phone.replace(/[^\d+]/g, '');
  return (
    <aside className="cz-topbar" aria-label="Duyuru ve iletişim">
      <div className="cz-container">
        {text ? (
          <p className="cz-topbar-slogan">
            <Sparkles aria-hidden className="size-3.5" />
            <span>{text}</span>
          </p>
        ) : (
          <span />
        )}
        <ul className="cz-topbar-contact" aria-label="İletişim">
          {email ? (
            <li>
              <a href={`mailto:${email}`}>
                <Mail aria-hidden className="size-3.5" />
                <span>{email}</span>
              </a>
            </li>
          ) : null}
          {phone ? (
            <li>
              <a href={`tel:${tel.startsWith('0') ? `+90${tel.slice(1)}` : tel}`}>
                <Phone aria-hidden className="size-3.5" />
                <span>{phone}</span>
              </a>
            </li>
          ) : null}
        </ul>
      </div>
    </aside>
  );
}
