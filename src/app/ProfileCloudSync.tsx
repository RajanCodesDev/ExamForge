import { useEffect } from 'react';
import { useServices } from '@/app/ServicesProvider';
import { useAuthStore } from '@/stores/auth';

const PUSH_INTERVAL_MS = 15_000;

/**
 * Keeps the signed-in profile's SQLite image backed up to the embedded cloud backend so the
 * same profile can be opened from another browser or device. Only changed snapshots are
 * uploaded, so an idle device never overwrites newer data from another device.
 */
export function ProfileCloudSync() {
  const user = useAuthStore((state) => state.user);
  const { cloudSync, driver } = useServices();

  useEffect(() => {
    if (!user || !cloudSync.isConfigured()) return;
    let cancelled = false;
    let inFlight = false;

    const push = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        await cloudSync.pushProfileSnapshot(user.username, driver);
      } catch {
        // Offline or backend unavailable: the periodic timer retries silently.
      } finally {
        inFlight = false;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') void push();
    };

    void push();
    const timer = window.setInterval(() => void push(), PUSH_INTERVAL_MS);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onVisibility);
    };
  }, [user, cloudSync, driver]);

  return null;
}
