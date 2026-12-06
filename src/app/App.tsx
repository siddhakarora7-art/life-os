import { useEffect, useState } from 'react';
import { RouterProvider } from 'react-router-dom';
import { Toaster } from 'sonner';
import { MotionConfig } from 'motion/react';
import { router } from './router';
import { ensureSeed } from '@/db/seed';
import { useApplyTheme, useSettings } from '@/hooks';
import { autoSnapshot, requestPersistence } from '@/services/backup';
import { carryForward } from '@/services/actions';
import { ErrorBoundary } from './ErrorBoundary';
import { ConfirmHost } from '@/design/ui';
import { Onboarding } from './Onboarding';
import { PageLoader } from './Shell';

export function App() {
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      try {
        await ensureSeed();
        await carryForward();
        setReady(true);
        // non-blocking housekeeping
        requestPersistence().catch(() => {});
        autoSnapshot().catch(() => {});
      } catch (e) {
        setBootError((e as Error).message);
      }
    })();
  }, []);
  const settings = useSettings();
  useApplyTheme(settings);

  if (bootError)
    return (
      <div className="grid h-dvh place-items-center p-6 text-center">
        <div>
          <div className="text-lg font-semibold">LIFE OS couldn't open its local database</div>
          <p className="mt-2 text-sm text-muted">{bootError}</p>
          <p className="mt-1 text-sm text-subtle">Private browsing modes can block IndexedDB. Try a normal window.</p>
        </div>
      </div>
    );
  if (!ready || !settings) return <div className="h-dvh"><PageLoader /></div>;

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion={settings.reduceMotion ? 'always' : 'user'}>
        {settings.onboarded ? <RouterProvider router={router} /> : <Onboarding settings={settings} />}
        <ConfirmHost />
        <Toaster theme={settings.theme} position="bottom-right" toastOptions={{ className: '!bg-[var(--surface-2)] !border-[var(--line-strong)] !text-[var(--fg)]' }} />
      </MotionConfig>
    </ErrorBoundary>
  );
}
