import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { EmptyState, PageHeader } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { useAuthStore, useCurrentUser } from '@/stores/auth';
import { Link } from 'react-router-dom';

export function RequireAuth({ children }: { children: ReactNode }) {
  const user = useAuthStore((state) => state.user);
  const location = useLocation();
  if (!user) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <>{children}</>;
}

export function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const user = useAuthStore((state) => state.user);
  if (user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const user = useCurrentUser();
  if (user.role !== 'admin') {
    return (
      <div className="space-y-6">
        <PageHeader title="Administrator only" description="Importing tests requires an administrator account." />
        <EmptyState
          icon={ShieldAlert}
          title="You do not have access to this page"
          description="Ask the administrator who created this device account to import test files."
          action={
            <Button asChild>
              <Link to="/tests">Back to the test library</Link>
            </Button>
          }
        />
      </div>
    );
  }
  return <>{children}</>;
}
