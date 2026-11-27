'use client';

import { Alert, Button } from '@cozomia/ui';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

type State = 'loading' | 'unsupported' | 'disabled' | 'denied' | 'off' | 'on';

function keyBytes(base64url: string) {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Browser push for this device: subscribe through the service worker, register it with the API. */
export function PushToggle() {
  const [state, setState] = useState<State>('loading');
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return setState('unsupported');
    void (async () => {
      const cfg = await api<{ data: { enabled: boolean; publicKey: string | null } }>('/push/config').catch(() => null);
      if (!cfg?.data.enabled || !cfg.data.publicKey) return setState('disabled');
      setPublicKey(cfg.data.publicKey);
      if (Notification.permission === 'denied') return setState('denied');
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? 'on' : 'off');
    })();
  }, []);

  const enable = async () => {
    if (!publicKey) return;
    setBusy(true);
    setError(null);
    try {
      if ((await Notification.requestPermission()) !== 'granted') return setState('denied');
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      await api('/me/push-subscriptions', { method: 'POST', body: { endpoint: json.endpoint, keys: json.keys } });
      setState('on');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    setError(null);
    try {
      const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (sub) {
        await api('/me/push-subscriptions', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => undefined);
        await sub.unsubscribe();
      }
      setState('off');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (state === 'loading' || state === 'disabled') return null;
  return (
    <section aria-labelledby="push-h" className="grid gap-2 rounded-lg border border-line bg-surface p-5">
      <h2 id="push-h" className="font-semibold">
        Bu cihazda anlık bildirimler
      </h2>
      <p className="text-sm text-muted">
        {state === 'on'
          ? 'Açık. Tarayıcı kapalıyken de yeni bildirimleri bu cihazda görürsünüz; hangi konularda gönderileceğini aşağıdaki “Anlık” sütunundan seçebilirsiniz.'
          : state === 'denied'
            ? 'Tarayıcınız bu site için bildirimleri engelliyor. Açmak için adres çubuğundaki site ayarlarından bildirim iznini verin.'
            : state === 'unsupported'
              ? 'Bu tarayıcı anlık bildirimleri desteklemiyor. iPhone/iPad’de siteyi ana ekrana ekleyerek kullanabilirsiniz.'
              : 'Kapalı. Açarsanız tarayıcı sizden izin ister.'}
      </p>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {state === 'on' ? (
        <div>
          <Button size="sm" variant="outline" loading={busy} onClick={disable}>
            Bu cihazda kapat
          </Button>
        </div>
      ) : state === 'off' ? (
        <div>
          <Button size="sm" loading={busy} onClick={enable}>
            Anlık bildirimleri aç
          </Button>
        </div>
      ) : null}
    </section>
  );
}
