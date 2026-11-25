import { type Metadata } from 'next';
import { Suspense } from 'react';
import { PaymentResult } from '@/components/commerce/payment-result';

export const metadata: Metadata = { title: 'Ödeme sonucu', robots: { index: false } };

export default function PaymentResultPage() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-14">
      <Suspense>
        <PaymentResult />
      </Suspense>
    </div>
  );
}
