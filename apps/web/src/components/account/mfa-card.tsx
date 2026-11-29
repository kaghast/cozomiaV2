'use client';

import { Alert, Badge, Button, Card, CardBody, CardDescription, CardHeader, CardTitle, Field, Input, Spinner } from '@cozomia/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

interface MfaStatus {
  enabled: boolean;
  enabledAt: string | null;
  recoveryCodesLeft: number;
  required: boolean;
}
interface Setup {
  secret: string;
  otpauthUri: string;
  qrSvg: string;
}

const fmt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long' });

/** Two-step verification (TOTP) — enrol with a QR code, keep recovery codes, turn off (ADR-036). */
export function MfaCard({ required, continueTo }: { required: boolean; continueTo: string | null }) {
  const qc = useQueryClient();
  const router = useRouter();
  const status = useQuery({ queryKey: ['me', 'mfa'], queryFn: () => api<{ data: MfaStatus }>('/me/mfa').then((r) => r.data) });
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [mode, setMode] = useState<'idle' | 'disable' | 'regenerate'>('idle');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['me', 'mfa'] });
    router.refresh();
  };
  const begin = useMutation({
    mutationFn: () => api<{ data: Setup }>('/me/mfa/setup', { method: 'POST' }).then((r) => r.data),
    onSuccess: (s) => {
      setSetup(s);
      setCode('');
      setError(null);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const enable = useMutation({
    mutationFn: () => api<{ data: { recoveryCodes: string[] } }>('/me/mfa/enable', { method: 'POST', body: { code } }).then((r) => r.data),
    onSuccess: (r) => {
      setSetup(null);
      setCodes(r.recoveryCodes);
      setCode('');
      refresh();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const disable = useMutation({
    mutationFn: () => api('/me/mfa/disable', { method: 'POST', body: { password, code } }),
    onSuccess: () => {
      setMode('idle');
      setCode('');
      setPassword('');
      refresh();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const regenerate = useMutation({
    mutationFn: () => api<{ data: { recoveryCodes: string[] } }>('/me/mfa/recovery-codes', { method: 'POST', body: { code } }).then((r) => r.data),
    onSuccess: (r) => {
      setMode('idle');
      setCode('');
      setCodes(r.recoveryCodes);
      refresh();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const s = status.data;
  const download = () => {
    const blob = new Blob([`Cozomia kurtarma kodları (${fmt.format(new Date())})\nHer kod bir kez kullanılabilir.\n\n${codes!.join('\n')}\n`], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'cozomia-kurtarma-kodlari.txt';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Card id="iki-adimli">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          İki adımlı doğrulama
          {s ? <Badge tone={s.enabled ? 'success' : 'neutral'}>{s.enabled ? 'Açık' : 'Kapalı'}</Badge> : null}
        </CardTitle>
        <CardDescription>
          Girişte şifrenize ek olarak telefonunuzdaki doğrulama uygulamasının ürettiği kod istenir. Şifreniz ele geçse bile hesabınıza girilemez.
        </CardDescription>
      </CardHeader>
      <CardBody className="grid gap-4">
        {required && !s?.enabled ? (
          <Alert tone="warning" title="Yönetim paneli için gerekli">
            Personel hesaplarında iki adımlı doğrulama zorunludur. Açtıktan sonra yönetim paneline devam edebilirsiniz.
          </Alert>
        ) : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {status.isPending ? <Spinner className="size-5" /> : null}

        {codes ? (
          <div className="grid gap-3 rounded-md border border-line bg-sunken p-4">
            <p className="font-medium">Kurtarma kodlarınız</p>
            <p className="text-sm text-muted">
              Telefonunuzu kaybederseniz bu kodlardan biriyle giriş yapabilirsiniz. Her kod bir kez kullanılır. Kodlar bir daha gösterilmeyecek; güvenli bir yere kaydedin.
            </p>
            <ul className="grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-sm sm:grid-cols-5" aria-label="Kurtarma kodları">
              {codes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={download}>
                Metin dosyası olarak indir
              </Button>
              <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(codes.join('\n'))}>
                Kopyala
              </Button>
              <Button size="sm" onClick={() => (continueTo ? window.location.assign(continueTo) : setCodes(null))}>
                {continueTo ? 'Kaydettim, yönetim paneline geç' : 'Kaydettim'}
              </Button>
            </div>
          </div>
        ) : null}

        {s && !s.enabled && !setup ? (
          <div>
            <Button onClick={() => begin.mutate()} loading={begin.isPending}>
              İki adımlı doğrulamayı aç
            </Button>
          </div>
        ) : null}

        {setup ? (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              enable.mutate();
            }}
          >
            <ol className="grid list-decimal gap-1 pl-5 text-sm">
              <li>Telefonunuza bir doğrulama uygulaması kurun (Google Authenticator, Microsoft Authenticator, 1Password…).</li>
              <li>Uygulamada “Hesap ekle”yi seçip aşağıdaki QR kodunu okutun.</li>
              <li>Uygulamada görünen 6 haneli kodu girin.</li>
            </ol>
            <div className="flex flex-wrap items-start gap-6">
              <img
                src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qrSvg)}`}
                alt="Doğrulama uygulaması için QR kodu"
                width={176}
                height={176}
                className="rounded-md border border-line bg-white p-2"
              />
              <div className="grid gap-1 text-sm">
                <span className="text-muted">QR okutamıyorsanız bu anahtarı elle girin:</span>
                <code className="select-all rounded bg-sunken px-2 py-1 font-mono tracking-wider">{setup.secret}</code>
                <span className="text-muted">Tür: zamana dayalı (TOTP), 6 hane, 30 saniye.</span>
              </div>
            </div>
            <Field id="mfa-enable-code" label="Doğrulama kodu">
              <Input autoComplete="one-time-code" inputMode="numeric" maxLength={7} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} className="max-w-40" />
            </Field>
            <div className="flex gap-2">
              <Button type="submit" loading={enable.isPending} disabled={!code.trim()}>
                Doğrula ve aç
              </Button>
              <Button type="button" variant="ghost" onClick={() => setSetup(null)}>
                Vazgeç
              </Button>
            </div>
          </form>
        ) : null}

        {s?.enabled && !codes ? (
          <div className="grid gap-3">
            <p className="text-sm text-muted">
              {s.enabledAt ? `${fmt.format(new Date(s.enabledAt))} tarihinde açıldı. ` : ''}
              Kalan kurtarma kodu: <strong className={s.recoveryCodesLeft <= 2 ? 'text-danger' : undefined}>{s.recoveryCodesLeft}</strong>
            </p>
            {mode === 'idle' ? (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => { setMode('regenerate'); setError(null); }}>
                  Yeni kurtarma kodları oluştur
                </Button>
                <Button size="sm" variant="ghost" onClick={() => { setMode('disable'); setError(null); }}>
                  Kapat
                </Button>
              </div>
            ) : (
              <form
                className="grid gap-3 rounded-md border border-line p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  setError(null);
                  if (mode === 'disable') disable.mutate();
                  else regenerate.mutate();
                }}
              >
                <p className="text-sm">
                  {mode === 'disable'
                    ? required
                      ? 'Kapatırsanız yönetim paneline yeniden kurana kadar giremezsiniz.'
                      : 'Kapatmak için şifrenizi ve uygulamadaki kodu girin.'
                    : 'Eski kodlar geçersiz olur. Onaylamak için uygulamadaki kodu girin.'}
                </p>
                {mode === 'disable' ? (
                  <Field id="mfa-disable-password" label="Şifre">
                    <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="max-w-72" />
                  </Field>
                ) : null}
                <Field id="mfa-confirm-code" label="Doğrulama kodu">
                  <Input autoComplete="one-time-code" inputMode="numeric" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} className="max-w-40" />
                </Field>
                <div className="flex gap-2">
                  <Button type="submit" size="sm" variant={mode === 'disable' ? 'danger' : 'primary'} loading={disable.isPending || regenerate.isPending}>
                    {mode === 'disable' ? 'İki adımlı doğrulamayı kapat' : 'Yeni kodları oluştur'}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => { setMode('idle'); setCode(''); setPassword(''); }}>
                    Vazgeç
                  </Button>
                </div>
              </form>
            )}
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
