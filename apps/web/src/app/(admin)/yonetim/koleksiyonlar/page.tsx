import { COLLECTION_DESCRIPTORS, COLLECTION_KINDS } from '@cozomia/validation';
import { Card, CardBody } from '@cozomia/ui';
import { type Metadata } from 'next';
import Link from 'next/link';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Koleksiyonlar' };

const HELP: Record<string, string> = {
  FAQ: 'Sayfalarda "Koleksiyon listesi" bloğuyla gösterilir; arama motorlarına SSS yapısal verisi gider.',
  TESTIMONIAL: 'Yalnızca yayın izni alınmış görüşler.',
  EVENT: 'Yaklaşan etkinlikler /etkinlikler sayfasında listelenir; her etkinliğin kendi sayfası olur.',
  PROJECT: 'Portfolyo: /projeler sayfası ve proje detay sayfaları.',
  SERVICE: 'Kurumsal hizmetler; Hizmetler sayfasına blokla eklenir.',
  LABS_PROJECT: 'Dijital ürünler ve eğitim teknolojileri: “Tüm Labs projeleri” sayfası ve LABS mega menüsü.',
};

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'content.read')) return <Forbidden permission="content.read" />;
  return (
    <>
      <PageHeader title="Koleksiyonlar" lead="Birden çok sayfada kullanılan, tek yerden yönetilen içerikler." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {COLLECTION_KINDS.map((k) => (
          <Link key={k} href={`/yonetim/koleksiyonlar/${k.toLowerCase()}`} className="block">
            <Card className="h-full transition-colors hover:border-ink">
              <CardBody>
                <p className="text-lg font-semibold">{COLLECTION_DESCRIPTORS[k].plural}</p>
                <p className="mt-2 text-sm text-muted">{HELP[k]}</p>
              </CardBody>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
