import { Alert } from '@cozomia/ui';
import { type Metadata } from 'next';

export const metadata: Metadata = { title: 'KVKK Aydınlatma Metni' };

/**
 * DRAFT privacy notice structure (KVKK Art. 10). Bracketed fields must be completed and the
 * full text approved by legal counsel before production launch. In Phase 1 this page moves
 * into the CMS with versioning; the version shown at registration is recorded in consent_records.
 */
export default function PrivacyNoticePage() {
  return (
    <article className="mx-auto max-w-3xl px-6 py-16 leading-relaxed">
      <Alert tone="warning" title="Taslak metin — hukuki inceleme bekliyor">
        Bu metin yapısal bir taslaktır. Köşeli parantez içindeki bilgiler tamamlanmalı ve metin yayın öncesinde
        hukuk danışmanı tarafından onaylanmalıdır.
      </Alert>
      <h1 className="font-display mt-10 text-4xl font-medium">Kişisel Verilerin Korunması Aydınlatma Metni</h1>
      <p className="mt-2 text-sm text-muted">Sürüm: 2026-01 (taslak)</p>

      <h2 className="mt-10 text-xl font-semibold">1. Veri sorumlusu</h2>
      <p className="mt-3 text-muted">
        6698 sayılı Kişisel Verilerin Korunması Kanunu (&quot;KVKK&quot;) uyarınca veri sorumlusu [şirket unvanı],
        [adres], [MERSİS no] (&quot;Cozomia&quot;)&apos;dır. İletişim: [kvkk e-posta adresi].
      </p>

      <h2 className="mt-8 text-xl font-semibold">2. İşlenen kişisel veriler ve amaçlar</h2>
      <ul className="mt-3 list-disc space-y-2 pl-6 text-muted">
        <li>Kimlik ve iletişim verileri (ad, soyad, e-posta, telefon): hesabın oluşturulması ve yönetimi, eğitim hizmetlerinin sunulması, sizinle iletişim.</li>
        <li>Müşteri işlem verileri (kayıt, sipariş, ödeme sonucu): sözleşmenin kurulması ve ifası, yasal yükümlülükler.</li>
        <li>İşlem güvenliği verileri (oturum kayıtları, maskelenmiş IP özetleri): bilgi güvenliğinin sağlanması.</li>
        <li>Pazarlama: yalnızca ayrıca açık rıza vermeniz halinde, eğitim ve etkinlik duyuruları.</li>
      </ul>

      <h2 className="mt-8 text-xl font-semibold">3. Hukuki sebepler</h2>
      <p className="mt-3 text-muted">
        KVKK m.5/2 (c) sözleşmenin kurulması ve ifası, (ç) hukuki yükümlülük, (f) meşru menfaat; pazarlama
        iletişimi için m.5/1 açık rıza. [Hukuk danışmanı tarafından teyit edilecektir.]
      </p>

      <h2 className="mt-8 text-xl font-semibold">4. Aktarım</h2>
      <p className="mt-3 text-muted">
        Veriler; barındırma, e-posta gönderimi ve ödeme hizmeti sağlayıcılarına, hizmetin gerektirdiği ölçüde
        aktarılabilir. Yurt dışına aktarım yapılması halinde KVKK m.9 kapsamındaki güvencelere uyulur.
        [Sağlayıcılar ve ülkeleri listelenecektir.]
      </p>

      <h2 className="mt-8 text-xl font-semibold">5. Toplama yöntemi</h2>
      <p className="mt-3 text-muted">Veriler, web sitesi ve mobil uygulama formları aracılığıyla elektronik ortamda toplanır.</p>

      <h2 className="mt-8 text-xl font-semibold">6. Haklarınız</h2>
      <p className="mt-3 text-muted">
        KVKK m.11 kapsamında verilerinizin işlenip işlenmediğini öğrenme, bilgi talep etme, düzeltilmesini veya
        silinmesini isteme ve diğer haklarınızı [başvuru kanalı] üzerinden kullanabilirsiniz. Başvurular en geç 30 gün
        içinde sonuçlandırılır.
      </p>
    </article>
  );
}
