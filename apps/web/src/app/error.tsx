'use client';

import { Button } from '@cozomia/ui';

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="mx-auto grid min-h-[60dvh] max-w-lg place-content-center gap-6 px-6 text-center">
      <h1 className="font-display text-3xl font-medium">Bir şeyler ters gitti</h1>
      <p className="text-muted">Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.</p>
      <div>
        <Button onClick={reset}>Tekrar dene</Button>
      </div>
    </main>
  );
}
