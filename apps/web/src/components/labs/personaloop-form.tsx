'use client';

import { Alert, Checkbox, Field, Input, Select } from '@cozomia/ui';
import { EARLY_ACCESS_USE_CASES, earlyAccessSchema } from '@cozomia/validation';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { useApiForm } from '@/components/auth/use-api-form';
import { trackConversion } from '@/components/site/consent-events';
import { api } from '@/lib/api/client';

const FORM_KEY = 'personaloop';
const PREFILL_EVENT = 'cz:personaloop-prefill';

/** A link to the early-access form that also preselects the use case (interest per studio). */
export function PrefillLink({ useCase, trackLabel, className, children }: { useCase: (typeof EARLY_ACCESS_USE_CASES)[number]; trackLabel: string; className?: string; children: ReactNode }) {
  return (
    <a
      href="#early-access"
      className={className}
      data-track="cta"
      data-track-label={trackLabel}
      onClick={() => window.dispatchEvent(new CustomEvent(PREFILL_EVENT, { detail: useCase }))}
    >
      {children} <span aria-hidden="true">→</span>
    </a>
  );
}

/**
 * Early-access form (ADR-050). Posts to /public/forms/personaloop/early-access: the submission is
 * stored, a CRM contact + lead is created (lead title = primary use case) and staff can be
 * notified (Yönetim → Formlar). The conversion is counted with the use case as its label.
 */
export function EarlyAccessForm() {
  const pathname = usePathname();
  const [done, setDone] = useState<string | null>(null);
  const { form, formError, handle } = useApiForm(earlyAccessSchema, {
    defaultValues: { name: '', email: '', company: '', role: '', useCase: '' as never, marketingConsent: false, website: '' },
  });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => {
    const onPrefill = (e: Event) => form.setValue('useCase', (e as CustomEvent<(typeof EARLY_ACCESS_USE_CASES)[number]>).detail, { shouldDirty: true });
    window.addEventListener(PREFILL_EVENT, onPrefill);
    return () => window.removeEventListener(PREFILL_EVENT, onPrefill);
  }, [form]);

  const onSubmit = handle(async (values) => {
    const res = await api<{ data: { message: string } }>(`/public/forms/${FORM_KEY}/early-access`, {
      method: 'POST',
      body: { ...values, pagePath: pathname },
      noRefresh: true,
    });
    trackConversion('form_submit', `${FORM_KEY}: ${values.useCase}`);
    setDone(res.data.message);
    form.reset();
  });

  if (done)
    return (
      <div role="status" className="pl-done">
        <p className="cz-label cz-accent">Listedesiniz</p>
        <p className="cz-h3 mt-3">{done}</p>
        <p className="cz-muted mt-3">Bu sayfayı kapatabilirsiniz — verdiğiniz e-posta adresine yazacağız.</p>
      </div>
    );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5" aria-describedby="pl-form-note">
      <div>
        <p className="cz-h4">Erken erişim isteyin</p>
        <p id="pl-form-note" className="mt-1.5 text-sm text-muted">
          * ile işaretli alanlar zorunludur.
        </p>
      </div>
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="pl-name" label="Ad soyad *" error={errors.name?.message}>
          <Input autoComplete="name" {...form.register('name')} />
        </Field>
        <Field id="pl-email" label="E-posta *" error={errors.email?.message}>
          <Input type="email" autoComplete="email" inputMode="email" {...form.register('email')} />
        </Field>
        <Field id="pl-org" label="Kurum" error={errors.company?.message}>
          <Input autoComplete="organization" {...form.register('company')} />
        </Field>
        <Field id="pl-role" label="Rol / mesleki geçmiş" error={errors.role?.message}>
          <Input autoComplete="organization-title" placeholder="ör. UX araştırmacısı, eğitim yöneticisi" {...form.register('role')} />
        </Field>
      </div>
      <Field id="pl-use" label="PersonaLoop’u en çok ne için kullanacaksınız? *" error={errors.useCase?.message}>
        <Select {...form.register('useCase')}>
          <option value="" disabled>
            Seçin
          </option>
          {EARLY_ACCESS_USE_CASES.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </Select>
      </Field>
      {/* Honeypot — hidden from people and assistive tech; bots tend to fill it. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="pl-website">Web sitesi</label>
        <input id="pl-website" tabIndex={-1} autoComplete="off" {...form.register('website')} />
      </div>
      <div className="grid gap-1.5">
        <label className="flex gap-3 text-sm leading-relaxed">
          <Checkbox aria-invalid={errors.privacyAck ? true : undefined} {...form.register('privacyAck')} />
          <span>
            <Link href="/kvkk-aydinlatma-metni" target="_blank" className="underline underline-offset-4">
              Aydınlatma metnini
            </Link>{' '}
            okudum; bilgilerimin erken erişim talebimin yönetilmesi amacıyla işleneceğini anladım. *
          </span>
        </label>
        {errors.privacyAck ? (
          <p role="alert" className="text-xs text-danger">
            {errors.privacyAck.message}
          </p>
        ) : null}
      </div>
      <label className="flex gap-3 text-sm leading-relaxed text-muted">
        <Checkbox {...form.register('marketingConsent')} />
        <span>PersonaLoop ürün güncellemelerini ara sıra e-postayla almak istiyorum. (İsteğe bağlı — istediğiniz zaman vazgeçebilirsiniz.)</span>
      </label>
      <div>
        <button type="submit" className="cz-btn cz-btn--red cz-btn--block disabled:opacity-60" disabled={isSubmitting} aria-busy={isSubmitting} data-track="cta" data-track-label="PersonaLoop · form · Erken erişim iste">
          {isSubmitting ? 'Gönderiliyor…' : 'Erken erişim iste'}
        </button>
      </div>
    </form>
  );
}
