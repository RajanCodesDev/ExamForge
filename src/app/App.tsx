import { HashRouter, Link, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { Compass } from 'lucide-react';
import { AuthBootstrap } from '@/app/AuthBootstrap';
import { ServicesProvider } from '@/app/ServicesProvider';
import { ThemeManager } from '@/app/ThemeManager';
import { RedirectIfAuthed, RequireAdmin, RequireAuth } from '@/app/guards';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { AnalyticsPage } from '@/features/analytics/AnalyticsPage';
import { AuthPage } from '@/features/auth/AuthPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { ExamPage } from '@/features/exam/ExamPage';
import { HistoryPage } from '@/features/history/HistoryPage';
import { ImportPage } from '@/features/import/ImportPage';
import { LeaderboardPage } from '@/features/leaderboard/LeaderboardPage';
import { TestDetailPage } from '@/features/library/TestDetailPage';
import { TestsPage } from '@/features/library/TestsPage';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { ResultsPage } from '@/features/results/ResultsPage';
import { SettingsPage } from '@/features/settings/SettingsPage';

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
      <Toaster richColors closeButton position="top-right" />
      <AuthBootstrap>
        <HashRouter>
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
              <Route path="/tests" element={<TestsPage />} />
              <Route path="/tests/:testId" element={<TestDetailPage />} />
              <Route
                path="/import"
                element={
                  <RequireAdmin>
                    <ImportPage />
                  </RequireAdmin>
                }
              />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/leaderboard" element={<LeaderboardPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </HashRouter>
      </AuthBootstrap>
    </ServicesProvider>
  );
}
