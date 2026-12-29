import { useState, type FormEvent } from 'react';
import { BookOpenCheck, CalendarDays, Target } from 'lucide-react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { toast } from '@/lib/toast';
import { useServices } from '@/app/ServicesProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { targetPapers } from '@/domain/auth';
import { errorMessage } from '@/domain/errors';
import { useAsync } from '@/hooks/useAsync';
import { useAuthStore, useCurrentUser } from '@/stores/auth';
import { PaperChoiceGroup } from './PaperChoice';

/**
 * One-time paper preference collected after account creation or first sign-in on an
 * existing profile. Choices come from the Exam Library sections so every exam type
 * (ASRB papers, NET English, or an admin-created type such as NET) can be selected.
 */
export function OnboardingPage() {
  const user = useCurrentUser();
  const { auth, testLibrary } = useServices();
  const updateUser = useAuthStore((state) => state.updateUser);
  const navigate = useNavigate();
  const location = useLocation();
  const [paper, setPaper] = useState<string | null>(user.targetPaper);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sections = useAsync(() => testLibrary.examSections(), []);

  if (user.targetPaper !== null) {
    return <Navigate to="/" replace />;
  }

  const loadingPapers = sections.state.status === 'loading';
  const sectionTitles =
    sections.state.status === 'success' ? sections.state.data.map((section) => section.title) : [];
  const paperOptions =
    sectionTitles.length > 0
      ? [...sectionTitles, ...targetPapers]
      : [...targetPapers];

  const state = location.state as { from?: unknown } | null;
  const destination =
    typeof state?.from === 'string' &&
    state.from.startsWith('/') &&
    state.from !== '/onboarding'
      ? state.from
      : '/';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paper) {
      setError('Choose an exam paper to continue.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const updated = await auth.setTargetPaper(user.id, paper);
      updateUser(updated);
      toast.success(`Target paper set to ${updated.targetPaper}.`);
      navigate(destination, { replace: true });
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <BookOpenCheck className="size-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-lg font-semibold">ExamForge</p>
            <p className="text-xs text-muted-foreground">Set up your preparation</p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <div className="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <Target className="size-3.5" aria-hidden="true" />
              Onboarding
            </div>
            <CardTitle className="text-xl">Which paper are you preparing for?</CardTitle>
            <CardDescription>
              Pick your exam type so Daily Quiz can show the right paper each day.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-5" onSubmit={handleSubmit} noValidate>
              {loadingPapers ? (
                <div className="flex items-center gap-2 rounded-lg border p-4 text-sm text-muted-foreground">
                  <Spinner />
                  Loading exam papers…
                </div>
              ) : (
                <PaperChoiceGroup
                  name="onboarding-target-paper"
                  value={paper}
                  onChange={(value) => {
                    setPaper(value);
                    setError(null);
                  }}
                  papers={paperOptions}
                  disabled={busy}
                />
              )}
              <p className="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                <CalendarDays className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                You can change this paper anytime in Settings.
              </p>
              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
              <Button className="w-full" type="submit" disabled={busy || loadingPapers || !paper}>
                {busy ? <Spinner /> : null}
                Continue
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
