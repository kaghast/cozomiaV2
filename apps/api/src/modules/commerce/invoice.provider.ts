import { type Order, type OrderItem } from '@cozomia/database';

export const INVOICE_PROVIDER = Symbol('INVOICE_PROVIDER');

export type InvoiceResult = { status: 'ISSUED'; number: string } | { status: 'PENDING' } | { status: 'FAILED'; message: string };

/**
 * e-Arşiv / e-Fatura integration point (EXTERNAL-DEPENDENCIES D-13, risk R-03). The provider
 * (integrator or accounting software) is not chosen yet.
 */
export interface InvoiceProvider {
  issue(order: Order & { items: OrderItem[] }): Promise<InvoiceResult>;
}

/** Until a provider is chosen: paid orders wait as PENDING and finance marks them issued manually. */
export class ManualInvoiceProvider implements InvoiceProvider {
  async issue(): Promise<InvoiceResult> {
    return { status: 'PENDING' };
  }
}
