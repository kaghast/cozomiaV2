import '@/styles/footer.css';
import { AuthAside, AuthTopBar } from '@/components/auth/auth-shell';
import { CompactFooter } from '@/components/site/site-footer';

/** Sign-in, sign-up and password pages: glass top bar with a way back, form + benefits panel. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="cz-auth grid min-h-dvh grid-rows-[auto_1fr_auto]">
      <AuthTopBar />
      <main id="main" className="mx-auto grid w-full max-w-6xl items-start gap-12 px-6 pb-16 pt-8 md:pt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        <div className="mx-auto w-full max-w-md rounded-2xl border border-white/70 bg-white/70 p-6 shadow-[0_24px_60px_-28px_rgb(44_44_44/0.35)] backdrop-blur-xl sm:p-8">{children}</div>
        <AuthAside />
      </main>
      <CompactFooter />
    </div>
  );
}
