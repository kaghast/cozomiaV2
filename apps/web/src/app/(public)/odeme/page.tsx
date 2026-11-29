import { type Metadata } from 'next';
import { CheckoutForm } from '@/components/commerce/checkout-form';

export const metadata: Metadata = { title: 'Ödeme', robots: { index: false } };

export default function CheckoutPage() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-14">
      <h1 className="mb-10 font-display text-3xl sm:text-4xl font-medium">Ödeme</h1>
      <CheckoutForm />
    </div>
  );
}
