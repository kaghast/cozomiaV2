import { Alert } from '@cozomia/ui';
import { type Metadata } from 'next';
import { MfaCard } from '@/components/account/mfa-card';
import { PasswordCard, SessionsCard } from '@/components/account/account-cards';
import { getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Güvenlik', robots: { index: false } };

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ gerekli?: string }> }) {
  const [me, { gerekli }] = await Promise.all([getMe(), searchParams]);
  if (!me) return null;
  const required = me.mfaSetupRequired || (me.isStaff && gerekli === '1' && !me.mfaEnabled);
  return (
    <div className="grid gap-8">
      <div>
        <h1 className="font-display text-4xl font-medium">Güvenlik</h1>
        <p className="mt-2 text-muted">Şifreniz, iki adımlı doğrulama ve açık oturumlarınız.</p>
      </div>
      {me.mfaSetupRequired ? (
        <Alert tone="warning">Yönetim paneline geçmeden önce iki adımlı doğrulamayı açmanız gerekiyor.</Alert>
      ) : null}
      <MfaCard required={required} continueTo={me.isStaff && gerekli === '1' ? '/yonetim' : null} />
      <PasswordCard />
      <SessionsCard />
    </div>
  );
}
