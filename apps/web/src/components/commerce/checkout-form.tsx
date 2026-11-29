'use client';

import { Alert, Button, Checkbox, Field, Input, Select, Spinner, Textarea } from '@cozomia/ui';
import { type MeDto } from '@cozomia/shared';
import { checkoutSchema } from '@cozomia/validation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useApiForm } from '@/components/auth/use-api-form';
import { DigitsInput, formatPhone, PhoneInput } from '@/components/forms/masked-inputs';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { type CartDto } from '@/lib/commerce-types';
import { useCart, Totals } from './cart-view';

/** Starts (or resumes) the provider payment page for an order; the key makes double clicks harmless. */
export async function goToPayment(orderId: string) {
  const storageKey = `cz_pay_${orderId}`;
  const key = sessionStorage.getItem(storageKey) ?? crypto.randomUUID();
  sessionStorage.setItem(storageKey, key);
  try {
    const r = await api<{ data: { paymentPageUrl: string } }>(`/orders/${orderId}/payments`, { method: 'POST', headers: { 'idempotency-key': key } });
    window.location.assign(r.data.paymentPageUrl);
  } catch (err) {
    sessionStorage.removeItem(storageKey); // a finished attempt needs a fresh key next time
    throw err;
  }
}

export function CheckoutForm() {
  const cart = useCart();
  const [me, setMe] = useState<{ email: string; firstName?: string; lastName?: string; phone?: string | null } | null | undefined>(undefined);
  useEffect(() => {
    api<{ data: MeDto }>('/me')
      .then((r) => setMe(r.data))
      .catch(() => setMe(null));
  }, []);

  if (me === null) {
    return (
      <Alert tone="info">
        Ödeme için giriş yapmanız gerekiyor.{' '}
        <Link href="/giris?next=/odeme" className="font-medium underline">
          Giriş yapın
        </Link>{' '}
        ya da{' '}
        <Link href="/kayit" className="font-medium underline">
          hesap oluşturun
        </Link>
        ; sepetiniz korunur.
      </Alert>
    );
  }
  if (me === undefined || cart.isPending) return <Spinner className="size-6" />;
  if (cart.error) return <Alert tone="danger">{errorMessage(cart.error)}</Alert>;
  if (!cart.data.items.length)
    return (
      <Alert tone="info">
        Sepetiniz boş. <Link href="/egitimler">Eğitimlere göz atın</Link>.
      </Alert>
    );
  return <Form cart={cart.data} me={me} />;
}

function Form({ cart, me }: { cart: CartDto; me: { email: string; firstName?: string; lastName?: string; phone?: string | null } }) {
  const { form, formError, handle } = useApiForm(checkoutSchema, {
    defaultValues: {
      billing: {
        type: 'INDIVIDUAL',
        fullName: [me.firstName, me.lastName].filter(Boolean).join(' '),
        email: me.email,
        phone: formatPhone(me.phone),
        identityNumber: '',
        companyName: '',
        taxOffice: '',
        taxNumber: '',
        address: '',
        city: '',
        district: '',
        zipCode: '',
        country: 'Türkiye',
      },
      preInfoVersion: cart.legal.preInfo,
      distanceSalesVersion: cart.legal.distanceSales,
      acceptPreInfo: false as unknown as true,
      acceptDistanceSales: false as unknown as true,
    },
  });
  const { errors, isSubmitting } = form.formState;
  const type = form.watch('billing.type');
  const blocked = cart.items.some((i) => i.issue);

  const onSubmit = handle(async (values) => {
    const order = (await api<{ data: { id: string; status: string } }>('/checkout', { method: 'POST', body: values })).data;
    if (order.status === 'PAID') {
      window.location.assign(`/odeme/sonuc?siparis=${order.id}`);
      return;
    }
    await goToPayment(order.id);
  });

  const b = errors.billing;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-10 lg:grid-cols-[1.6fr_1fr]">
      <div className="grid content-start gap-8">
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <fieldset className="grid gap-5">
          <legend className="mb-4 text-xl font-semibold">Fatura bilgileri</legend>
          <Field id="billing-type" label="Fatura türü">
            <Select {...form.register('billing.type')}>
              <option value="INDIVIDUAL">Bireysel</option>
              <option value="CORPORATE">Kurumsal</option>
            </Select>
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="billing-name" label="Ad soyad" error={b?.fullName?.message}>
              <Input autoComplete="name" {...form.register('billing.fullName')} />
            </Field>
            {type === 'INDIVIDUAL' ? (
              <Field id="billing-tckn" label="T.C. kimlik numarası" error={b?.identityNumber?.message} hint="Fatura için gereklidir; şifreli saklanır.">
                <DigitsInput maxLength={11} placeholder="11 haneli" {...form.register('billing.identityNumber')} />
              </Field>
            ) : (
              <Field id="billing-company" label="Şirket unvanı" error={b?.companyName?.message}>
                <Input autoComplete="organization" {...form.register('billing.companyName')} />
              </Field>
            )}
          </div>
          {type === 'CORPORATE' ? (
            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="billing-taxoffice" label="Vergi dairesi" error={b?.taxOffice?.message}>
                <Input {...form.register('billing.taxOffice')} />
              </Field>
              <Field id="billing-taxno" label="Vergi numarası" hint="10 haneli VKN (şahıs şirketinde T.C. kimlik no)" error={b?.taxNumber?.message}>
                <DigitsInput maxLength={11} {...form.register('billing.taxNumber')} />
              </Field>
            </div>
          ) : null}
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="billing-email" label="E-posta" error={b?.email?.message}>
              <Input type="email" autoComplete="email" {...form.register('billing.email')} />
            </Field>
            <Field id="billing-phone" label="Telefon" error={b?.phone?.message}>
              <PhoneInput {...form.register('billing.phone')} />
            </Field>
          </div>
          <Field id="billing-address" label="Adres" error={b?.address?.message}>
            <Textarea rows={3} autoComplete="street-address" {...form.register('billing.address')} />
          </Field>
          <div className="grid gap-5 sm:grid-cols-3">
            <Field id="billing-city" label="İl" error={b?.city?.message}>
              <Input autoComplete="address-level1" {...form.register('billing.city')} />
            </Field>
            <Field id="billing-district" label="İlçe" error={b?.district?.message}>
              <Input autoComplete="address-level2" {...form.register('billing.district')} />
            </Field>
            <Field id="billing-zip" label="Posta kodu" error={b?.zipCode?.message}>
              <DigitsInput maxLength={5} autoComplete="postal-code" placeholder="34000" {...form.register('billing.zipCode')} />
            </Field>
          </div>
        </fieldset>

        <fieldset className="grid gap-3">
          <legend className="mb-3 text-xl font-semibold">Sözleşmeler</legend>
          <Consent id="accept-preinfo" href="/on-bilgilendirme-formu" text="Ön bilgilendirme formunu" error={errors.acceptPreInfo?.message} reg={form.register('acceptPreInfo')} />
          <Consent id="accept-distance" href="/mesafeli-satis-sozlesmesi" text="Mesafeli satış sözleşmesini" error={errors.acceptDistanceSales?.message} reg={form.register('acceptDistanceSales')} />
        </fieldset>
      </div>

      <aside aria-label="Sipariş özeti" className="grid content-start gap-5 rounded-lg border border-line bg-surface p-6">
        <ul className="grid gap-3 text-sm">
          {cart.items.map((i) => (
            <li key={i.itemId} className="flex justify-between gap-4">
              <span>
                {i.name}
                {i.cohortName ? <span className="block text-muted">{i.cohortName}</span> : null}
              </span>
              <span className="tabular-nums">{formatTlSafe(i.totalMinor)}</span>
            </li>
          ))}
        </ul>
        <Totals totals={cart.totals} />
        {blocked ? (
          <Alert tone="warning">
            Sepetinizde satın alınamayan bir kalem var. <Link href="/sepet">Sepete dönün</Link>.
          </Alert>
        ) : null}
        <Button type="submit" size="lg" loading={isSubmitting} disabled={blocked} data-track="cta" data-track-label="Ödemeye ilerle">
          Güvenli ödemeye ilerle
        </Button>
        <p className="text-xs text-muted">Kart bilgileriniz ödeme kuruluşunun (iyzico) sayfasında girilir; Cozomia kart bilgisi görmez ve saklamaz.</p>
      </aside>
    </form>
  );
}

const tl = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
const formatTlSafe = (m: number) => tl.format(m / 100);

function Consent({ id, href, text, error, reg }: { id: string; href: string; text: string; error?: string; reg: React.InputHTMLAttributes<HTMLInputElement> & { name: string } }) {
  return (
    <div className="grid gap-1">
      <label className="flex gap-3 text-sm leading-relaxed">
        <Checkbox id={id} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} {...reg} />
        <span>
          <Link href={href} target="_blank" className="underline underline-offset-4">
            {text}
          </Link>{' '}
          okudum ve onaylıyorum.
        </span>
      </label>
      {error ? (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
