'use client';

import { Alert, Checkbox, Field, Input, Select, Textarea } from '@cozomia/ui';
import { formSubmissionSchema } from '@cozomia/validation';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useApiForm } from '@/components/auth/use-api-form';
import { PhoneInput } from '@/components/forms/masked-inputs';
import { trackConversion } from '@/components/site/consent-events';
import { api } from '@/lib/api/client';

/** `topics`: when given, a required “Talep türü” select is shown (sent as the subject). */
export function ContactForm({ formKey, showCompany, topics = [] }: { formKey: string; showCompany: boolean; topics?: string[] }) {
  const pathname = usePathname();
  const [done, setDone] = useState<string | null>(null);
  const { form, formError, handle } = useApiForm(formSubmissionSchema, {
    defaultValues: { name: '', email: '', phone: '', company: '', subject: topics[0] ?? '', message: '', marketingConsent: false, website: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = handle(async (values) => {
    const res = await api<{ data: { message: string } }>(`/public/forms/${formKey}/submissions`, {
      method: 'POST',
      body: { ...values, pagePath: pathname },
      noRefresh: true,
    });
    trackConversion('form_submit', formKey);
    setDone(res.data.message);
    form.reset();
  });

  if (done) return <Alert tone="success">{done}</Alert>;

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id={`${formKey}-name`} label="Ad soyad" error={errors.name?.message}>
          <Input autoComplete="name" {...form.register('name')} />
        </Field>
        <Field id={`${formKey}-email`} label="E-posta" error={errors.email?.message}>
          <Input type="email" autoComplete="email" {...form.register('email')} />
        </Field>
        <Field id={`${formKey}-phone`} label="Cep telefonu" error={errors.phone?.message}>
          <PhoneInput {...form.register('phone')} />
        </Field>
        {showCompany ? (
          <Field id={`${formKey}-company`} label="Kurum" error={errors.company?.message}>
            <Input autoComplete="organization" {...form.register('company')} />
          </Field>
        ) : !topics.length ? (
          <Field id={`${formKey}-subject`} label="Konu (isteğe bağlı)" error={errors.subject?.message}>
            <Input {...form.register('subject')} />
          </Field>
        ) : null}
        {topics.length ? (
          <Field id={`${formKey}-topic`} label="Talep türü" error={errors.subject?.message} className={showCompany ? 'sm:col-span-2' : undefined}>
            <Select {...form.register('subject')}>
              {topics.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
      </div>
      <Field id={`${formKey}-message`} label="Mesajınız" error={errors.message?.message}>
        <Textarea rows={6} {...form.register('message')} />
      </Field>
      {/* Honeypot — hidden from people and assistive tech; bots tend to fill it. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={`${formKey}-website`}>Web sitesi</label>
        <input id={`${formKey}-website`} tabIndex={-1} autoComplete="off" {...form.register('website')} />
      </div>
      <div className="grid gap-1.5">
        <label className="flex gap-3 text-sm leading-relaxed">
          <Checkbox aria-invalid={errors.privacyAck ? true : undefined} {...form.register('privacyAck')} />
          <span>
            <Link href="/kvkk-aydinlatma-metni" target="_blank" className="underline underline-offset-4">
              Aydınlatma metnini
            </Link>{' '}
            okudum; mesajıma yanıt verilmesi amacıyla bilgilerimin işlenmesini anladım.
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
        <span>Eğitim ve etkinliklerden e-posta ile haberdar olmak istiyorum. (İsteğe bağlı)</span>
      </label>
      <div>
        <button type="submit" className="cz-btn cz-btn--red cz-btn--block disabled:opacity-60" disabled={isSubmitting} aria-busy={isSubmitting}>
          {isSubmitting ? 'Gönderiliyor…' : 'Gönder'}
        </button>
      </div>
    </form>
  );
}
