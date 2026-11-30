import { KeyRound, LogIn, MailCheck, ShieldCheck, UserPlus } from 'lucide-react';

const ICONS = { login: LogIn, register: UserPlus, forgot: KeyRound, reset: ShieldCheck, verify: MailCheck } as const;

export function AuthHeading({ title, lead, icon }: { title: string; lead?: string; icon?: keyof typeof ICONS }) {
  const Icon = icon ? ICONS[icon] : null;
  return (
    <div className="mb-8">
      {Icon ? (
        <span className="mb-5 grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
          <Icon className="size-6" strokeWidth={1.8} aria-hidden />
        </span>
      ) : null}
      <h1 className="font-display text-2xl sm:text-3xl">{title}</h1>
      {lead ? <p className="mt-3 text-muted">{lead}</p> : null}
    </div>
  );
}
