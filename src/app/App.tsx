import { lazy, Suspense, type CSSProperties } from 'react';
import { HashRouter, Link, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { Compass } from 'lucide-react';
import { AuthBootstrap } from '@/app/AuthBootstrap';
import { NativeLifecycle } from '@/app/NativeLifecycle';
import { ServiceWorkerUpdateNotice } from '@/app/ServiceWorkerUpdateNotice';
import { ServicesProvider } from '@/app/ServicesProvider';
import { ThemeManager } from '@/app/ThemeManager';
import { RedirectIfAuthed, RequireAdmin, RequireAuth } from '@/app/guards';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { PageLoading } from '@/components/ui/spinner';
import { TOAST_DURATION_MS } from '@/lib/toast';

const AdminPage = lazy(async () => ({
  default: (await import('@/features/admin/AdminPage')).AdminPage,
}));
const AnalyticsPage = lazy(async () => ({
  default: (await import('@/features/analytics/AnalyticsPage')).AnalyticsPage,
}));
const AuthPage = lazy(async () => ({
  default: (await import('@/features/auth/AuthPage')).AuthPage,
}));
const DashboardPage = lazy(async () => ({
  default: (await import('@/features/dashboard/DashboardPage')).DashboardPage,
}));
const DailyQuizPage = lazy(async () => ({
  default: (await import('@/features/dailyQuiz/DailyQuizPage')).DailyQuizPage,
}));
const OnboardingPage = lazy(async () => ({
  default: (await import('@/features/onboarding/OnboardingPage')).OnboardingPage,
}));
const ExamPage = lazy(async () => ({
  default: (await import('@/features/exam/ExamPage')).ExamPage,
}));
const HistoryPage = lazy(async () => ({
  default: (await import('@/features/history/HistoryPage')).HistoryPage,
}));
const HelpPage = lazy(async () => ({
  default: (await import('@/features/help/HelpPage')).HelpPage,
}));
const ImportPage = lazy(async () => ({
  default: (await import('@/features/import/ImportPage')).ImportPage,
}));
const GeneratePage = lazy(async () => ({
  default: (await import('@/features/ai/GeneratePage')).GeneratePage,
}));
const LeaderboardPage = lazy(async () => ({
  default: (await import('@/features/leaderboard/LeaderboardPage')).LeaderboardPage,
}));
const TestDetailPage = lazy(async () => ({
  default: (await import('@/features/library/TestDetailPage')).TestDetailPage,
}));
const SharedTestPage = lazy(async () => ({
  default: (await import('@/features/library/SharedTestPage')).SharedTestPage,
}));
const TestsPage = lazy(async () => ({
  default: (await import('@/features/library/TestsPage')).TestsPage,
}));
const ProfilePage = lazy(async () => ({
  default: (await import('@/features/profile/ProfilePage')).ProfilePage,
}));
const ResultsPage = lazy(async () => ({
  default: (await import('@/features/results/ResultsPage')).ResultsPage,
}));
const SettingsPage = lazy(async () => ({
  default: (await import('@/features/settings/SettingsPage')).SettingsPage,
}));
const DesignPreviewPage = lazy(async () => ({
  default: (await import('@/features/design/DesignPreviewPage')).DesignPreviewPage,
}));

function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <EmptyState
        icon={Compass}
        title="Page not found"
        description="The address does not match any screen in this application. It may be an outdated link."
        action={
          <Button asChild>
            <Link to="/">Go to dashboard</Link>
          </Button>
        }
      />
    </div>
  );
}

export function App() {
  return (
    <ServicesProvider>
      <ThemeManager />
      <Toaster
        richColors
        closeButton
        position="top-right"
        duration={TOAST_DURATION_MS}
        visibleToasts={1}
        gap={8}
        offset={16}
        mobileOffset={12}
        style={{ '--width': '280px' } as CSSProperties}
        toastOptions={{
          style: {
            padding: '8px 10px',
            fontSize: '12px',
            gap: '4px',
            borderRadius: '6px',
          },
        }}
      />
      <ServiceWorkerUpdateNotice />
      <AuthBootstrap>
        <HashRouter>
          <NativeLifecycle />
          <Suspense fallback={<PageLoading label="Loading screenâ€¦" />}>
            <Routes>
            <Route
              path="/login"
              element={
                <RedirectIfAuthed>
                  <AuthPage mode="login" />
                </RedirectIfAuthed>
              }
            />
            <Route
              path="/register"
              element={
                <RedirectIfAuthed>
                  <AuthPage mode="register" />
                </RedirectIfAuthed>
              }
            />

            {/* Full-screen routes outside the application chrome. */}
            <Route
              path="/onboarding"
              element={
                <RequireAuth>
                  <OnboardingPage />
                </RequireAuth>
              }
            />
            <Route
              path="/exam/:attemptId"
              element={
                <RequireAuth>
                  <ExamPage />
                </RequireAuth>
              }
            />
            <Route
              path="/results/:attemptId"
              element={
                <RequireAuth>
                  <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
                    <ResultsPage />
                  </div>
                </RequireAuth>
              }
            />

            <Route
              element={
                <RequireAuth>
                  <AppShell />
                </RequireAuth>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="/daily-quiz" element={<DailyQuizPage />} />
              <Route path="/tests" element={<TestsPage />} />
              <Route path="/tests/:testId" element={<TestDetailPage />} />
              <Route path="/users/:username/tests/:testId" element={<SharedTestPage />} />
              <Route path="/import" element={<ImportPage />} />
              <Route path="/generate" element={<GeneratePage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/leaderboard" element={<LeaderboardPage />} />
              <Route
                path="/admin"
                element={
                  <RequireAdmin>
                    <AdminPage />
                  </RequireAdmin>
                }
              />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/help" element={<HelpPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/design-preview" element={<DesignPreviewPage />} />
            </Route>

            <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </HashRouter>
      </AuthBootstrap>
    </ServicesProvider>
  );
}

