import { Wordmark } from '@/components/wordmark';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr]">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center px-6">
        <Wordmark />
      </header>
      <main id="main" className="flex items-start justify-center px-6 pb-16 pt-8 md:pt-16">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
