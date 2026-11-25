import { Alert } from '@cozomia/ui';

export function Forbidden({ permission }: { permission: string }) {
  return (
    <Alert tone="danger" title="Erişim yetkiniz yok">
      Bu sayfa için &quot;{permission}&quot; yetkisi gerekir.
    </Alert>
  );
}
