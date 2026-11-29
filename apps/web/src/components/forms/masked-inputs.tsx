'use client';

import { Input } from '@cozomia/ui';
import { type ComponentProps } from 'react';

type InputProps = ComponentProps<typeof Input>;

/**
 * Formats a phone number while typing. Turkish numbers become "0532 682 07 17"; numbers
 * starting with + and another country code keep "+" and digits only. Letters never get in.
 */
export function formatPhone(value: string | null | undefined): string {
  if (!value) return '';
  const intl = value.trim().startsWith('+');
  let d = value.replace(/\D/g, '');
  if (intl && !d.startsWith('90')) return `+${d.slice(0, 15)}`;
  if (d.startsWith('90') && (intl || d.length > 11)) d = d.slice(2);
  if (d && !d.startsWith('0')) d = `0${d}`;
  d = d.slice(0, 11);
  return [d.slice(0, 4), d.slice(4, 7), d.slice(7, 9), d.slice(9, 11)].filter(Boolean).join(' ');
}

/** Phone input with live formatting; works with react-hook-form `register` and controlled use. */
export function PhoneInput({ onChange, placeholder = '0532 123 45 67', ...props }: InputProps) {
  return (
    <Input
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      placeholder={placeholder}
      maxLength={17}
      {...props}
      onChange={(e) => {
        e.target.value = formatPhone(e.target.value);
        onChange?.(e);
      }}
    />
  );
}

/** Digits-only input (T.C. kimlik no, vergi no, posta kodu): anything else is dropped as you type. */
export function DigitsInput({ onChange, maxLength, ...props }: InputProps & { maxLength: number }) {
  return (
    <Input
      inputMode="numeric"
      autoComplete="off"
      pattern="[0-9]*"
      maxLength={maxLength}
      {...props}
      onChange={(e) => {
        e.target.value = e.target.value.replace(/\D/g, '').slice(0, maxLength);
        onChange?.(e);
      }}
    />
  );
}
