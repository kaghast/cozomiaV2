import { type Metadata } from 'next';
import { SupportRequests } from '@/components/account/support-requests';

export const metadata: Metadata = { title: 'Taleplerim', robots: { index: false } };

export default function RequestsPage() {
  return (
    <div className="grid gap-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl">Taleplerim</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Sorularınızı ve isteklerinizi buradan iletin, yanıtlarımızı takip edin. Yanıtımız
          sorununuzu çözdüyse talebi “Çözüldü” olarak işaretleyip puanlayabilirsiniz.
        </p>
      </div>
      <SupportRequests />
    </div>
  );
}
