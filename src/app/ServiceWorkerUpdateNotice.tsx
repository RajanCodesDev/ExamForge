import { useEffect } from 'react';
import { toast } from '@/lib/toast';

const UPDATE_CHECK_INTERVAL_MS = 60_000;

function isExamRoute(): boolean {
  return window.location.hash.startsWith('#/exam/');
}

/**
 * The web build uses an auto-updating service worker: a new worker calls skipWaiting and
 * clientsClaim, so it takes control as soon as it is downloaded. This effect
 *  - polls for a newer worker while the app stays open (and when the tab becomes visible),
 *  - reloads straight away when the app is not in the middle of an attempt, and
 *  - otherwise shows a reload notice so an exam is never interrupted.
 * Electron and Capacitor never register a service worker, so this is a no-op there.
 */
export function ServiceWorkerUpdateNotice() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;

    const onControllerChange = () => {
      // The first controller is the initial install, not an update.
      if (!hadController) {
        hadController = true;
        return;
      }
      if (isExamRoute()) {
        toast.info('A new version of ExamForge is ready.', {
          id: 'examforge-update',
          description: 'Reload when you are not in the middle of an attempt.',
          duration: Number.POSITIVE_INFINITY,
          action: {
            label: 'Reload',
            onClick: () => window.location.reload(),
          },
        });
        return;
      }
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };

    const checkForUpdate = () => {
      void navigator.serviceWorker
        .getRegistration()
        .then((registration) => registration?.update())
        .catch(() => undefined);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkForUpdate();
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = window.setInterval(checkForUpdate, UPDATE_CHECK_INTERVAL_MS);

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(timer);
    };
  }, []);

  return null;
}
