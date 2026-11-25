import Link from 'next/link';

/**
 * Text wordmark. Deliberately NOT a logo: the official Cozomia logo will replace this
 * component once supplied (brand/README.md). No identity is invented here.
 */
export function Wordmark({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="font-display text-xl font-medium tracking-tight text-ink">
      Cozomia
    </Link>
  );
}
