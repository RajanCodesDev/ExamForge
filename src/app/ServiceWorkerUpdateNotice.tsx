import { useEffect } from 'react';
import { toast } from 'sonner';

/**
 * The web build uses an auto-updating service worker: a new worker calls skipWaiting and
 * clientsClaim, so it can take control while the old page is still open. This notice
 * makes that transition visible and offers a reload, without interrupting an in-progress
 * exam on its own. Electron and Capacitor never register a service worker, so the effect
 * is a no-op there.
 */
export function ServiceWorkerUpdateNotice() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let hadController = Boolean(navigator.serviceWorker.controller);

    const onControllerChange = () => {
      // The first controller is the initial install, not an update.
      if (!hadController) {
        hadController = true;
        return;
      }
      toast.info('A new version of ExamForge is ready.', {
        id: 'examforge-update',
        description: 'Reload when you are not in the middle of an attempt.',
        duration: Number.POSITIVE_INFINITY,
        action: {
          label: 'Reload',
          onClick: () => window.location.reload(),
        },
      });
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  return null;
}
