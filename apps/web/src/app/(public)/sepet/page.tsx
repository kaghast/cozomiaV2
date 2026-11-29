import { ShoppingBag } from 'lucide-react';
import { type Metadata } from 'next';
import { CartView } from '@/components/commerce/cart-view';
import { type CartSuggestion } from '@/components/commerce/empty-cart';
import { getPrograms } from '@/lib/commerce';

export const metadata: Metadata = { title: 'Sepet', robots: { index: false } };

export default async function CartPage() {
  // Shown only when the cart is empty: up to three open programmes (purchasable first).
  const programs = await getPrograms().catch(() => []);
  const suggestions: CartSuggestion[] = [...programs]
    .sort((a, b) => Number(b.purchasable) - Number(a.purchasable))
    .slice(0, 3)
    .map((p) => ({ title: p.title, slug: p.slug, summary: p.summary, fromMinor: p.fromMinor, delivery: p.delivery, durationMinutes: p.durationMinutes }));
  return (
    <div className="mx-auto max-w-6xl px-6 py-14">
      <h1 className="mb-10 flex items-center gap-3 font-display text-2xl sm:text-3xl">
        <ShoppingBag className="size-7 text-accent" strokeWidth={1.8} aria-hidden /> Sepet
      </h1>
      <CartView suggestions={suggestions} />
    </div>
  );
}
