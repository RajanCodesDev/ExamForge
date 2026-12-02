import { useEffect, type ReactNode } from 'react';
import { useServices } from '@/app/ServicesProvider';
import { Spinner } from '@/components/ui/spinner';
import { readSession, clearSession } from '@/lib/session';
import { useAuthStore } from '@/stores/auth';

/**
 * Restores the local session by validating the stored user id against the database.
 * No role or identity is trusted from localStorage.
 */
export function AuthBootstrap({ children }: { children: ReactNode }) {
  const { auth } = useServices();
  const status = useAuthStore((state) => state.status);
  const signIn = useAuthStore((state) => state.signIn);
  const finishBootstrap = useAuthStore((state) => state.finishBootstrap);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const session = readSession();
      if (!session) {
        if (!cancelled) finishBootstrap();
        return;
      }
      try {
        const user = await auth.getUser(session.userId);
        if (cancelled) return;
        if (user) signIn(user);
        else clearSession();
      } catch {
        if (!cancelled) clearSession();
      } finally {
        if (!cancelled) finishBootstrap();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [auth, finishBootstrap, signIn]);

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center gap-3 text-sm text-muted-foreground">
        <Spinner />
        <span>Restoring your session…</span>
      </div>
    );
  }

  return <>{children}</>;
}
