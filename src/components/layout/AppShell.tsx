import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  BookOpenCheck,
  CalendarDays,
  HelpCircle,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Palette,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Trophy,
  Upload,
  UserRound,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { InstallAppButton } from './InstallAppButton';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const primaryNav: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/daily-quiz', label: 'Daily Quiz', icon: CalendarDays },
  { to: '/tests', label: 'Test library', icon: BookOpenCheck },
  { to: '/generate', label: 'Generate with AI', icon: Sparkles },
  { to: '/history', label: 'Attempt history', icon: History },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
  { to: '/import', label: 'Import tests', icon: Upload },
];

const adminNavItem: NavItem = { to: '/admin', label: 'Admin', icon: ShieldCheck };

const secondaryNav: NavItem[] = [
  { to: '/profile', label: 'Profile', icon: UserRound },
  { to: '/help', label: 'Help', icon: HelpCircle },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/design-preview', label: 'Design preview', icon: Palette },
];

export function ThemeToggle({ className }: { className?: string }) {
  const mode = useThemeStore((state) => state.mode);
  const setMode = useThemeStore((state) => state.setMode);
  const isDark =
    mode === 'dark' ||
    (mode === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={className}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={() => setMode(isDark ? 'light' : 'dark')}
    >
      {isDark ? <Sun /> : <Moon />}
    </Button>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
        <BookOpenCheck className="size-5" aria-hidden="true" />
      </div>
      <div className="leading-tight">
        <p className="text-sm font-semibold tracking-tight">ExamForge</p>
        <p className="text-[11px] text-muted-foreground">Cloud-synced exam platform</p>
      </div>
    </div>
  );
}

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  return (
    <nav className="space-y-1" aria-label="Primary">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.99]',
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground',
              )
            }
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  const user = useAuthStore((state) => state.user);
  const signOut = useAuthStore((state) => state.signOut);
  const navigate = useNavigate();

  return (
    <div className="flex h-full flex-col gap-5 p-4">
      <Brand />
      <Separator />
      <div className="flex-1 space-y-6 overflow-y-auto">
        <NavList
          items={user?.role === 'admin' ? [...primaryNav, adminNavItem] : primaryNav}
          onNavigate={onNavigate}
        />
        <div className="space-y-1">
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Account
          </p>
          <NavList items={secondaryNav} onNavigate={onNavigate} />
        </div>
      </div>
      <Separator />
      <InstallAppButton className="w-full justify-start" />
      {user ? (
        <div className="space-y-3">
          <button
            type="button"
            className="flex w-full items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => {
              signOut();
              navigate('/login');
            }}
            aria-label={`Switch from ${user.username} profile`}
          >
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
              {user.initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{user.username}</p>
              <p className="truncate text-xs text-muted-foreground">
                {user.passwordless ? user.profileCode : user.email}
              </p>
            </div>
            <Badge variant={user.role === 'admin' ? 'warning' : 'secondary'}>{user.role}</Badge>
          </button>
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start"
            onClick={() => {
              signOut();
              navigate('/login');
            }}
          >
            <LogOut />
            Switch profile / sign out
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function AppShell() {
  const location = useLocation();
  // The open menu is tied to the path where it was opened. Navigating elsewhere
  // closes it during render, without an effect that triggers a second render.
  const [openPath, setOpenPath] = useState<string | null>(null);
  const mobileOpen = openPath === location.pathname;
  const setMobileOpen = (open: boolean) => setOpenPath(open ? location.pathname : null);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenPath(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r bg-card lg:block">
        <SidebarBody />
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            className="absolute inset-y-0 left-0 w-72 border-r bg-card shadow-xl animate-drawer-in"
          >
            <div className="absolute right-3 top-[calc(0.75rem+env(safe-area-inset-top))]">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
              >
                <X />
              </Button>
            </div>
            <div className="h-full pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
              <SidebarBody onNavigate={() => setMobileOpen(false)} />
            </div>
          </div>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-3 border-b bg-background/90 px-4 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur lg:hidden">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu />
            </Button>
            <Brand />
          </div>
          <ThemeToggle />
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:py-8">
          <div key={location.pathname} className="animate-page-in">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

