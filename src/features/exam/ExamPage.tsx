import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  Flag,
  Pause,
  Play,
  Plus,
  Save,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import { useServices } from '@/app/ServicesProvider';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { ErrorPanel } from '@/components/ui/feedback';
import { PageLoading, Spinner } from '@/components/ui/spinner';
import type { AttemptWithContext } from '@/domain/entities';
import { errorMessage } from '@/domain/errors';
import { hasAnyAnswer } from '@/domain/questions/shared';
import { formatClockFromMs, pausedRemainingMs, remainingMs } from '@/domain/timer';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { formatDateTime, formatDuration, titleCase } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';
import { QuestionAnswerInput, QuestionPrompt } from './QuestionView';

interface LocalAnswer {
  answer: unknown;
  isMarked: boolean;
  isVisited: boolean;
}

type AnswerMap = Record<string, LocalAnswer>;

function emptyAnswer(): LocalAnswer {
  return { answer: null, isMarked: false, isVisited: false };
}

export function ExamPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const user = useCurrentUser();
  const { exam } = useServices();
  const { state, reload } = useAsync(async () => {
    if (!attemptId) throw new Error('An attempt id is required');
    return exam.getAttempt(user.id, attemptId);
  }, [user.id, attemptId]);

  if (state.status === 'loading') {
    return (
      <div className="min-h-screen bg-muted/30">
        <PageLoading label="Opening your attempt…" />
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <ErrorPanel message={state.message} onRetry={reload} />
      </div>
    );
  }
  if (state.data.attempt.status === 'submitted') {
    return <Navigate to={`/results/${state.data.attempt.id}`} replace />;
  }
  return <ExamRunner key={state.data.attempt.id} context={state.data} />;
}

function ExamRunner({ context }: { context: AttemptWithContext }) {
  const user = useCurrentUser();
  const { exam } = useServices();
  const navigate = useNavigate();
  const { attempt, questions } = context;
  const lastIndex = Math.max(0, questions.length - 1);
  const initialIndex = Math.min(Math.max(attempt.currentQuestionIndex, 0), lastIndex);

  const [answers, setAnswers] = useState<AnswerMap>(() =>
    Object.fromEntries(
      context.answers.map((answer) => [
        answer.questionSnapshot.id,
        {
          answer: answer.answer,
          isMarked: answer.isMarked,
          isVisited: answer.isVisited,
        } satisfies LocalAnswer,
      ]),
    ),
  );
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [timerSubmitError, setTimerSubmitError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pauseConfirmOpen, setPauseConfirmOpen] = useState(false);
  const [pausing, setPausing] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [deadlineAt, setDeadlineAt] = useState(attempt.deadlineAt);
  const [durationSeconds, setDurationSeconds] = useState(attempt.durationSeconds);
  const [pausedAt, setPausedAt] = useState<string | null>(attempt.pausedAt);
  const submittedRef = useRef(false);
  const autoSubmitStarted = useRef(false);
  const saveSequence = useRef(0);
  const pendingSave = useRef<Promise<void> | null>(null);

  const current = questions[currentIndex];
  const currentAnswer = current ? answers[current.id] ?? emptyAnswer() : emptyAnswer();
  const remaining = pausedAt
    ? pausedRemainingMs(deadlineAt, pausedAt, nowMs)
    : remainingMs(deadlineAt, nowMs);
  const expired = !pausedAt && remaining === 0;

  const persist = useCallback(
    async (sourceQuestionId: string, value: LocalAnswer, index: number) => {
      const sequence = ++saveSequence.current;
      setSaveState('saving');
      setSaveError(null);
      const operation = (async () => {
        try {
          await exam.saveAnswer({
            userId: user.id,
            attemptId: attempt.id,
            sourceQuestionId,
            answer: value.answer,
            isMarked: value.isMarked,
            isVisited: value.isVisited,
            currentQuestionIndex: index,
          });
          if (sequence === saveSequence.current) setSaveState('saved');
        } catch (error) {
          if (sequence === saveSequence.current) {
            setSaveState('error');
            setSaveError(errorMessage(error));
          }
          throw error;
        }
      })();
      pendingSave.current = operation;
      try {
        await operation;
      } catch {
        // The error is shown in the save indicator; navigation/submit remains usable.
      } finally {
        if (pendingSave.current === operation) pendingSave.current = null;
      }
    },
    [attempt.id, exam, user.id],
  );

  const submit = useCallback(
    async (via: 'manual' | 'timer') => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);
      setTimerSubmitError(null);
      try {
        // A click/expiry can race the last answer autosave. Flush it before scoring so
        // the result includes the answer the student just entered.
        await pendingSave.current;
        const result = await exam.submit(user.id, attempt.id, via);
        if (via === 'timer') toast.info('Time is up — your attempt was submitted automatically.');
        navigate(`/results/${result.attemptId}`, { replace: true });
      } catch (error) {
        submittedRef.current = false;
        setSubmitting(false);
        if (via === 'timer') {
          setTimerSubmitError(errorMessage(error));
        } else {
          toast.error(errorMessage(error));
        }
      }
    },
    [attempt.id, exam, navigate, user.id],
  );

  const pauseExam = useCallback(async () => {
    setPausing(true);
    try {
      // A pause must not land before the answer the student just entered.
      await pendingSave.current;
      const updated = await exam.pause(user.id, attempt.id);
      setDeadlineAt(updated.deadlineAt);
      setPausedAt(updated.pausedAt);
      setNowMs(Date.now());
      setPauseConfirmOpen(false);
      toast.success('Exam paused — the timer is stopped.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setPausing(false);
    }
  }, [attempt.id, exam, user.id]);

  const resumeExam = useCallback(async () => {
    setResuming(true);
    try {
      const updated = await exam.resume(user.id, attempt.id);
      setDeadlineAt(updated.deadlineAt);
      setPausedAt(updated.pausedAt);
      setNowMs(Date.now());
      toast.success('Exam resumed — the timer is running again.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setResuming(false);
    }
  }, [attempt.id, exam, user.id]);

  const addTime = useCallback(async () => {
    try {
      await pendingSave.current;
      const updated = await exam.extendTime(user.id, attempt.id, 60);
      setDeadlineAt(updated.deadlineAt);
      setDurationSeconds(updated.durationSeconds);
      setNowMs(Date.now());
      toast.success('Added 1 minute to the timer.');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }, [attempt.id, exam, user.id]);

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [pausedAt]);

  useEffect(() => {
    if (!expired || submitting || autoSubmitStarted.current) return;
    autoSubmitStarted.current = true;
    void submit('timer');
  }, [expired, submit, submitting]);

  const navigateTo = useCallback(
    (index: number) => {
      const targetIndex = Math.min(Math.max(index, 0), lastIndex);
      const target = questions[targetIndex];
      if (!target) return;
      const targetAnswer = answers[target.id] ?? emptyAnswer();
      const next = { ...targetAnswer, isVisited: true };
      setAnswers((previous) => ({ ...previous, [target.id]: next }));
      setCurrentIndex(targetIndex);
      if (targetIndex !== currentIndex) {
        void persist(target.id, next, targetIndex);
      }
    },
    [answers, currentIndex, lastIndex, persist, questions],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (pausedAt) return;
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName)) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        navigateTo(currentIndex + 1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        navigateTo(currentIndex - 1);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentIndex, navigateTo, pausedAt]);

  const sectionGroups = useMemo(() => {
    const groups = new Map<string, { title: string; questions: typeof questions }>();
    for (const question of questions) {
      const group = groups.get(question.sectionId) ?? { title: question.sectionTitle, questions: [] };
      group.questions.push(question);
      groups.set(question.sectionId, group);
    }
    return [...groups.entries()];
  }, [questions]);

  if (!current) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <ErrorPanel message="This attempt has no questions. It cannot be continued." />
      </div>
    );
  }

  function updateAnswer(value: unknown) {
    if (!current) return;
    const next = { ...(answers[current.id] ?? emptyAnswer()), answer: value, isVisited: true };
    setAnswers((previous) => ({ ...previous, [current.id]: next }));
    void persist(current.id, next, currentIndex);
  }

  function toggleMark() {
    if (!current) return;
    const next = {
      ...(answers[current.id] ?? emptyAnswer()),
      isMarked: !currentAnswer.isMarked,
      isVisited: true,
    };
    setAnswers((previous) => ({ ...previous, [current.id]: next }));
    void persist(current.id, next, currentIndex);
  }

  function clearAnswer() {
    if (!current) return;
    const next = { ...currentAnswer, answer: null, isVisited: true };
    setAnswers((previous) => ({ ...previous, [current.id]: next }));
    void persist(current.id, next, currentIndex);
  }

  function markAndNext() {
    if (!current) return;
    const next = { ...currentAnswer, isMarked: true, isVisited: true };
    setAnswers((previous) => ({ ...previous, [current.id]: next }));
    void persist(current.id, next, currentIndex);
    if (currentIndex < lastIndex) navigateTo(currentIndex + 1);
  }

  const answeredCount = questions.filter((question) => hasAnyAnswer(answers[question.id]?.answer)).length;
  const markedCount = questions.filter((question) => answers[question.id]?.isMarked).length;
  const visitedCount = questions.filter((question) => answers[question.id]?.isVisited).length;
  const unansweredCount = questions.length - answeredCount;
  const progress = questions.length > 0 ? (answeredCount / questions.length) * 100 : 0;

  const timerTone =
    remaining <= 60_000
      ? 'border-destructive/40 bg-destructive/10 text-destructive'
      : remaining <= 5 * 60_000
        ? 'border-warning/40 bg-warning/10 text-warning'
        : 'border-border bg-card text-foreground';

  if (submitting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4">
        <Card className="w-full max-w-md">
          <CardContent className="flex flex-col items-center gap-4 p-10 text-center">
            <Spinner className="size-8 text-primary" />
            <div>
              <p className="font-semibold">Submitting your attempt</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Scoring from the stored question snapshots and writing the immutable result.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (pausedAt) {
    return (
      <div className="flex min-h-screen flex-col bg-muted/30">
        <header className="border-b bg-background/95 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:px-6">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Save and leave the paused exam"
              onClick={() => navigate('/')}
            >
              <ArrowLeft />
            </Button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{context.test.title}</p>
              <p className="truncate text-xs text-muted-foreground">
                Paused · {user.username} · version {context.testVersion.version}
              </p>
            </div>
            <div
              className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 font-mono text-sm font-semibold"
              role="timer"
              aria-label="Time remaining while paused"
            >
              <Pause className="size-4" aria-hidden="true" />
              {formatClockFromMs(remaining)}
            </div>
          </div>
        </header>
        <main className="mx-auto flex w-full max-w-7xl flex-1 items-center justify-center px-4 py-10 pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
          <Card className="w-full max-w-md">
            <CardContent className="space-y-5 p-6 text-center sm:p-8">
              <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Pause className="size-7" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h1 className="text-xl font-semibold">Exam paused</h1>
                <p className="text-sm text-muted-foreground">
                  The timer is stopped and your questions are hidden. Every answer is already saved
                  on this device.
                </p>
              </div>
              <div className="rounded-lg border bg-background p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Time remaining
                </p>
                <p className="mt-1 font-mono text-3xl font-semibold">{formatClockFromMs(remaining)}</p>
                <p className="mt-1 text-xs text-muted-foreground">Paused {formatDateTime(pausedAt)}</p>
              </div>
              <Button
                className="w-full"
                size="lg"
                autoFocus
                onClick={() => void resumeExam()}
                disabled={resuming}
              >
                {resuming ? <Spinner className="size-4" /> : <Play />}
                {resuming ? 'Resuming…' : 'Resume exam'}
              </Button>
              <Button
                variant="outline"
                className="w-full"
                onClick={() => navigate('/')}
                disabled={resuming}
              >
                Save &amp; leave
              </Button>
              <p className="text-xs text-muted-foreground">
                You can close the app. The pause is stored, and the clock stays stopped until you
                resume.
              </p>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  if (expired && timerSubmitError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4">
        <Card className="w-full max-w-xl">
          <CardContent className="space-y-4 p-8">
            <div className="space-y-1">
              <p className="font-semibold">Time is up</p>
              <p className="text-sm text-muted-foreground">
                The deadline has passed, but the automatic submission did not complete. Your
                answers are still stored. Retry to submit the attempt now.
              </p>
            </div>
            <ErrorPanel
              message={timerSubmitError}
              onRetry={() => {
                void submit('timer');
              }}
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted/30 pb-10">
      <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:px-6">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Save and leave the exam"
            onClick={() => {
              toast.success('Progress is stored. You can resume from the dashboard.');
              navigate('/');
            }}
          >
            <ArrowLeft />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{context.test.title}</p>
            <p className="truncate text-xs text-muted-foreground">
              {current.sectionTitle} · {user.username} · version {context.testVersion.version}
            </p>
          </div>
          <div
            className={cn('flex items-center gap-2 rounded-lg border px-3 py-2 font-mono text-sm font-semibold', timerTone)}
            role="timer"
            aria-label="Time remaining"
          >
            <Clock className="size-4" aria-hidden="true" />
            {formatClockFromMs(remaining)}
          </div>
          <Button
            variant="outline"
            aria-label="Add 1 minute to the timer"
            title="Add 1 minute"
            onClick={() => void addTime()}
            disabled={submitting || expired}
          >
            <Plus />
            <span className="hidden sm:inline">+1 min</span>
          </Button>
          <Button
            variant="outline"
            aria-label="Pause exam"
            title="Pause exam"
            onClick={() => setPauseConfirmOpen(true)}
            disabled={submitting || pausing || expired}
          >
            <Pause />
            <span className="hidden sm:inline">Pause</span>
          </Button>
          <Button onClick={() => setConfirmOpen(true)} disabled={submitting}>
            <Send />
            Submit test
          </Button>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-4 px-4 py-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-6 lg:grid-cols-[1fr_310px]">
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          Question {currentIndex + 1} of {questions.length}. {titleCase(current.type)}.
          {currentAnswer.isMarked ? ' Marked for review.' : ''}
        </p>
        <div className="space-y-4">
          <Card>
            <CardHeader className="gap-3 border-b pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">
                    Question {currentIndex + 1} of {questions.length}
                  </Badge>
                  <Badge variant="outline">{titleCase(current.type)}</Badge>
                  {current.difficulty ? (
                    <Badge variant="outline">{titleCase(current.difficulty)}</Badge>
                  ) : null}
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-success">+{current.marks} marks</span>
                  {current.resolvedNegativeMarks > 0 ? (
                    <span className="font-medium text-destructive">
                      −{current.resolvedNegativeMarks} negative
                    </span>
                  ) : null}
                </div>
              </div>
              <QuestionPrompt question={current} />
            </CardHeader>
            <CardContent className="space-y-5 pt-5">
              <QuestionAnswerInput
                key={current.id}
                question={current}
                answer={currentAnswer.answer}
                onChange={updateAnswer}
              />

              <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                <Button
                  variant="outline"
                  onClick={() => navigateTo(currentIndex - 1)}
                  disabled={currentIndex === 0}
                  aria-keyshortcuts="ArrowLeft"
                >
                  <ChevronLeft />
                  Previous
                </Button>
                <Button
                  variant="outline"
                  onClick={clearAnswer}
                  disabled={!hasAnyAnswer(currentAnswer.answer)}
                >
                  <Eraser />
                  Clear
                </Button>
                <Button variant="outline" onClick={toggleMark}>
                  <Flag className={currentAnswer.isMarked ? 'fill-warning text-warning' : undefined} />
                  {currentAnswer.isMarked ? 'Unmark' : 'Mark for review'}
                </Button>
                <Button variant="secondary" onClick={markAndNext} disabled={currentIndex === lastIndex}>
                  <Flag />
                  Mark & Next
                </Button>
                <div className="flex-1" />
                {currentIndex < lastIndex ? (
                  <Button onClick={() => navigateTo(currentIndex + 1)} aria-keyshortcuts="ArrowRight">
                    Save & Next
                    <ChevronRight />
                  </Button>
                ) : (
                  <Button onClick={() => setConfirmOpen(true)}>
                    <Send />
                    Review & submit
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Save className="size-3.5" />
                  {saveState === 'saving'
                    ? 'Saving…'
                    : saveState === 'saved'
                      ? 'All changes stored'
                      : saveState === 'error'
                        ? 'Save failed'
                        : 'Answers save as you select them'}
                </span>
                {saveState === 'error' && saveError ? (
                  <span className="flex flex-wrap items-center gap-2" role="alert">
                    <span className="text-destructive">{saveError}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void persist(current.id, currentAnswer, currentIndex)}
                    >
                      Retry save
                    </Button>
                  </span>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Question palette</CardTitle>
              <CardDescription>
                {answeredCount} answered · {unansweredCount} unanswered · {markedCount} marked
              </CardDescription>
              <Progress value={progress} className="mt-2" />
            </CardHeader>
            <CardContent className="space-y-4">
              {sectionGroups.map(([sectionId, group]) => (
                <div key={sectionId} className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {group.title}
                  </p>
                  <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8 lg:grid-cols-6">
                    {group.questions.map((question) => {
                      const index = questions.findIndex((item) => item.id === question.id);
                      const local = answers[question.id];
                      const answered = hasAnyAnswer(local?.answer);
                      const marked = Boolean(local?.isMarked);
                      const isCurrent = index === currentIndex;
                      return (
                        <button
                          key={question.id}
                          type="button"
                          onClick={() => navigateTo(index)}
                          aria-label={`Question ${index + 1}: ${
                            isCurrent ? 'current, ' : ''
                          }${answered ? 'answered' : 'unanswered'}${marked ? ', marked for review' : ''}`}
                          aria-current={isCurrent ? 'step' : undefined}
                          className={cn(
                            'relative flex h-9 items-center justify-center rounded-md border text-xs font-semibold transition-colors',
                            answered && marked && 'border-warning/50 bg-warning/20 text-warning',
                            answered && !marked && 'border-success/40 bg-success/15 text-success',
                            !answered && marked && 'border-warning/50 bg-warning/10 text-warning',
                            !answered && !marked && 'border-border bg-background text-muted-foreground hover:bg-accent',
                            isCurrent && 'ring-2 ring-primary ring-offset-1 ring-offset-background',
                            local?.isVisited && !answered && 'bg-muted',
                          )}
                        >
                          {index + 1}
                          {marked ? (
                            <Flag className="absolute -right-0.5 -top-0.5 size-2.5 fill-current" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="space-y-1.5 border-t pt-3 text-xs text-muted-foreground">
                <Legend className="border-primary bg-primary" label="Current question" />
                <Legend className="border-success/40 bg-success/15" label="Answered" />
                <Legend className="border-warning/50 bg-warning/20" label="Answered & marked" />
                <Legend className="border-warning/50 bg-warning/10" label="Marked, unanswered" />
                <Legend className="border-border bg-background" label="Unanswered" />
              </div>

              <Button className="w-full" onClick={() => setConfirmOpen(true)}>
                <Send />
                Submit test
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                {visitedCount} of {questions.length} questions visited ·{' '}
                {formatDuration(durationSeconds)} allotted
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-start gap-2 p-4 text-xs text-muted-foreground">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" />
              <p>
                Answers are written to SQLite immediately. Refreshing or restarting the app does not
                reset the deadline. Pausing stops the clock until you resume.
              </p>
            </CardContent>
          </Card>
        </aside>
      </main>

      <AlertDialog open={pauseConfirmOpen} onOpenChange={setPauseConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Pause this exam?</AlertDialogTitle>
            <AlertDialogDescription>
              The timer stops and your questions are hidden until you resume. Answers are already
              saved on this device.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pausing}>Keep working</AlertDialogCancel>
            <AlertDialogAction
              disabled={pausing}
              onClick={(event) => {
                event.preventDefault();
                void pauseExam();
              }}
            >
              {pausing ? 'Pausing…' : 'Pause exam'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Submit this attempt?</AlertDialogTitle>
            <AlertDialogDescription>
              Your attempt and result become immutable after submission.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Answered</dt>
              <dd className="font-semibold">
                {answeredCount} / {questions.length}
              </dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Unanswered</dt>
              <dd className="font-semibold">{unansweredCount}</dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Marked for review</dt>
              <dd className="font-semibold">{markedCount}</dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Time remaining</dt>
              <dd className="font-semibold">{formatClockFromMs(remaining)}</dd>
            </div>
          </dl>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep working</AlertDialogCancel>
            <AlertDialogAction onClick={() => void submit('manual')}>
              Submit final attempt
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className={cn('size-3 rounded border', className)} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
