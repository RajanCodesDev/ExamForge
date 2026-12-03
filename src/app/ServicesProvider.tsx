import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { errorMessage } from '@/domain/errors';
import { createPlatformDriver } from '@/platform/createDriver';
import type { SqlDriver } from '@/data/driver';
import { createAppServices, type AppServices } from '@/services';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

type BootState =
  | { status: 'booting' }
  | { status: 'error'; message: string }
  | { status: 'ready'; services: AppServices };

const ServicesContext = createContext<AppServices | null>(null);

export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useServices must be used inside ServicesProvider');
  return services;
}

function BootScreen({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="w-full max-w-md space-y-6 text-center">{children}</div>
    </div>
  );
}

export function ServicesProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<BootState>({ status: 'booting' });

  useEffect(() => {
    let cancelled = false;
    let activeDriver: SqlDriver | undefined;
    let snapshotTimer: number | undefined;
    let activeServices: AppServices | undefined;
    const snapshotOnExit = () => {
      if (activeServices) void activeServices.backup.createSnapshot('post-operation').catch(() => undefined);
    };
    (async () => {
      try {
        const driver = await createPlatformDriver();
        activeDriver = driver;
        const services = await createAppServices(driver);
        if (!cancelled) {
          activeServices = services;
          setState({ status: 'ready', services });
          snapshotTimer = window.setInterval(() => {
            void services.backup.createSnapshot('periodic').catch(() => undefined);
          }, 15 * 60 * 1000);
          window.addEventListener('beforeunload', snapshotOnExit);
        } else {
          await driver.close();
          activeDriver = undefined;
        }
      } catch (error) {
        if (!cancelled) setState({ status: 'error', message: errorMessage(error) });
      }
    })();
    return () => {
      cancelled = true;
      if (snapshotTimer !== undefined) window.clearInterval(snapshotTimer);
      window.removeEventListener('beforeunload', snapshotOnExit);
      if (activeDriver) {
        const driver = activeDriver;
        activeDriver = undefined;
        void driver.close();
      }
    };
  }, []);

  if (state.status === 'booting') {
    return (
      <BootScreen>
        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <span className="text-xl font-bold">EF</span>
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-semibold">Starting ExamForge</h1>
          <p className="text-sm text-muted-foreground">
            Opening the local database and applying migrations…
          </p>
        </div>
        <div className="flex justify-center">
          <Spinner className="size-5" />
        </div>
      </BootScreen>
    );
  }

  if (state.status === 'error') {
    return (
      <BootScreen>
        <div role="alert" className="space-y-3">
          <h1 className="text-xl font-semibold">ExamForge could not start</h1>
          <p className="text-sm text-muted-foreground">{state.message}</p>
          <p className="text-xs text-muted-foreground">
            Nothing was deleted. Check that this device allows local storage, then reload.
          </p>
        </div>
        <Button onClick={() => window.location.reload()}>Reload application</Button>
      </BootScreen>
    );
  }

  return <ServicesContext.Provider value={state.services}>{children}</ServicesContext.Provider>;
}
