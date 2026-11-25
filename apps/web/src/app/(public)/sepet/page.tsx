import { type Metadata } from 'next';
import { CartView } from '@/components/commerce/cart-view';

export const metadata: Metadata = { title: 'Sepet', robots: { index: false } };

export default function CartPage() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-14">
      <h1 className="mb-10 font-display text-5xl font-medium">Sepet</h1>
      <CartView />
    </div>
  );
}
