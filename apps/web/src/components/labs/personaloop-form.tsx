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
        <p className="cz-label cz-accent">You’re on the list</p>
        <p className="cz-h3 mt-3">{done}</p>
        <p className="cz-muted mt-3">You can close this page — we’ll write to the e-mail address you gave us.</p>
      </div>
    );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5" aria-describedby="pl-form-note">
      <div>
        <p className="cz-h4">Request early access</p>
        <p id="pl-form-note" className="mt-1.5 text-sm text-muted">
          Fields marked * are required.
        </p>
      </div>
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="pl-name" label="Name *" error={errors.name?.message}>
          <Input autoComplete="name" {...form.register('name')} />
        </Field>
        <Field id="pl-email" label="Email *" error={errors.email?.message}>
          <Input type="email" autoComplete="email" inputMode="email" {...form.register('email')} />
        </Field>
        <Field id="pl-org" label="Organization" error={errors.company?.message}>
          <Input autoComplete="organization" {...form.register('company')} />
        </Field>
        <Field id="pl-role" label="Role / professional background" error={errors.role?.message}>
          <Input autoComplete="organization-title" placeholder="e.g. UX researcher, L&D manager" {...form.register('role')} />
        </Field>
      </div>
      <Field id="pl-use" label="What would you primarily use PersonaLoop for? *" error={errors.useCase?.message}>
        <Select {...form.register('useCase')}>
          <option value="" disabled>
            Choose one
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
        <label htmlFor="pl-website">Website</label>
        <input id="pl-website" tabIndex={-1} autoComplete="off" {...form.register('website')} />
      </div>
      <div className="grid gap-1.5">
        <label className="flex gap-3 text-sm leading-relaxed">
          <Checkbox aria-invalid={errors.privacyAck ? true : undefined} {...form.register('privacyAck')} />
          <span>
            I have read the{' '}
            <Link href="/kvkk-aydinlatma-metni" target="_blank" className="underline underline-offset-4">
              privacy notice
            </Link>{' '}
            (in Turkish) and understand my details are used to manage my early-access request. *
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
        <span>Send me occasional PersonaLoop product updates by e-mail. (Optional — you can unsubscribe at any time.)</span>
      </label>
      <div>
        <button type="submit" className="cz-btn cz-btn--red cz-btn--block disabled:opacity-60" disabled={isSubmitting} aria-busy={isSubmitting} data-track="cta" data-track-label="PersonaLoop · form · Request Early Access">
          {isSubmitting ? 'Sending…' : 'Request Early Access'}
        </button>
      </div>
    </form>
  );
}
