'use client';

import { Input } from '@cozomia/ui';
import { Eye, EyeOff, type LucideIcon } from 'lucide-react';
import { type ComponentProps, useState } from 'react';
import { PhoneInput } from './masked-inputs';

type InputProps = ComponentProps<typeof Input>;

/**
 * Input with a leading icon. `Field` passes id/aria props to its child, so they land on the
 * real <input> here (labels and error descriptions keep working).
 */
export function IconInput({ icon: Icon, className, ...props }: InputProps & { icon: LucideIcon }) {
  return (
    <div className="relative">
      <Icon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
      <Input {...props} className={`pl-10 ${className ?? ''}`} />
    </div>
  );
}

export function IconPhoneInput({ icon: Icon, className, ...props }: InputProps & { icon: LucideIcon }) {
  return (
    <div className="relative">
      <Icon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
      <PhoneInput {...props} className={`pl-10 ${className ?? ''}`} />
    </div>
  );
}

/** Password field with a leading icon and a show/hide toggle. */
export function PasswordInput({ icon: Icon, className, ...props }: Omit<InputProps, 'type'> & { icon: LucideIcon }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Icon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
      <Input {...props} type={visible ? 'text' : 'password'} className={`pl-10 pr-11 ${className ?? ''}`} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-subtle hover:bg-sunken hover:text-ink"
        aria-label={visible ? 'Şifreyi gizle' : 'Şifreyi göster'}
        aria-pressed={visible}
      >
        {visible ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </button>
    </div>
  );
}
