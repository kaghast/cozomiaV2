import { type Metadata } from 'next';
import { DataRequests } from '@/components/account/data-requests';

export const metadata: Metadata = { title: 'Gizlilik ve kişisel veriler', robots: { index: false } };

export default function PrivacyPage() {
  return (
    <div className="grid gap-8">
      <div>
        <h1 className="font-display text-4xl font-medium">Gizlilik ve kişisel veriler</h1>
        <p className="mt-2 max-w-2xl text-muted">
          KVKK’nın 11. maddesi kapsamındaki haklarınızı buradan kullanabilirsiniz. Başvurular en geç 30 gün içinde yanıtlanır.
        </p>
      </div>
      <DataRequests />
    </div>
  );
}
