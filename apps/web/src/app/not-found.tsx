import { Button } from '@cozomia/ui';
import Link from 'next/link';

export default function NotFound() {
  return (
    <main id="main" className="mx-auto grid min-h-dvh max-w-lg place-content-center gap-6 px-6 text-center">
      <p className="font-mono text-sm text-muted">404</p>
      <h1 className="font-display text-2xl sm:text-3xl">Sayfa bulunamadı</h1>
      <p className="text-muted">Aradığınız sayfa taşınmış veya hiç var olmamış olabilir.</p>
      <div>
        <Button asChild variant="outline">
          <Link href="/">Ana sayfaya dön</Link>
        </Button>
      </div>
    </main>
  );
}
