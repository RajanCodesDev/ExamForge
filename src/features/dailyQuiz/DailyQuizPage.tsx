import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Languages,
  PlayCircle,
  RefreshCw,
  Timer,
  Trophy,
  WifiOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { useServices } from '@/app/ServicesProvider';
import type { AttemptHistoryItem, ResumedAttempt } from '@/domain/entities';
import type { DailyQuizLoadResult } from '@/services/dailyQuizService';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorPanel, PageHeader } from '@/components/ui/feedback';
import { PageLoading, Spinner } from '@/components/ui/spinner';
import { errorMessage } from '@/domain/errors';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime, formatDuration, formatMarks, formatPercent } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';

function formatQuizDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return date;
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function QuizMetric({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: typeof CalendarDays;
}) {
  return (
    <div className="rounded-lg border p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Icon className="size-3.5" aria-hidden="true" />
        {label}
      </div>
      <p className="mt-1.5 text-lg font-semibold tracking-tight">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function DailyQuizPage() {
  const user = useCurrentUser();
  const { dailyQuiz, exam } = useServices();
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);

  const { state, reload } = useAsync(async () => {
    const result = await dailyQuiz.loadForUser(user.id, {
      paper: user.targetPaper ?? undefined,
    });
    const [resumable, history] = await Promise.all([
      exam.resumable(user.id),
      exam.history(user.id),
    ]);
    return { result, resumable, history };
  }, [user.id, user.targetPaper]);

  async function startQuiz(testId: string) {
    setStarting(true);
    try {
      const started = await exam.startOrResume(user.id, testId);
      navigate(`/exam/${started.attemptId}`);
    } catch (error) {
      toast.error(errorMessage(error));
      setStarting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Quiz"
        description="A fresh ASRB paper every day: 15 General Knowledge and 15 English questions, with +1 for a correct answer and −0.25 for a wrong one."
        actions={
          <Button variant="outline" onClick={reload}>
            <RefreshCw />
            Refresh
          </Button>
        }
      />

      {state.status === 'loading' ? <PageLoading label="Loading today's Daily Quiz…" /> : null}
      {state.status === 'error' ? <ErrorPanel message={state.message} onRetry={reload} /> : null}

      {state.status === 'success' ? (
        state.data.result.status === 'unavailable' ? (
          <EmptyState
            icon={state.data.result.reason === 'not_published' ? CalendarDays : WifiOff}
            title={
              state.data.result.reason === 'not_published'
                ? "Today's Daily Quiz is not ready yet"
                : 'Daily Quiz is unavailable'
            }
            description={`${state.data.result.message} Selected paper: ${state.data.result.paper} · ${formatQuizDate(state.data.result.date)}.`}
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button onClick={reload}>
                  <RefreshCw />
                  Try again
                </Button>
                <Button variant="outline" asChild>
                  <Link to="/settings">Change paper in Settings</Link>
                </Button>
              </div>
            }
          />
        ) : (
          <DailyQuizContent
            result={state.data.result}
            resumable={state.data.resumable}
            history={state.data.history}
            starting={starting}
            onStart={(testId) => void startQuiz(testId)}
          />
        )
      ) : null}
    </div>
  );
}

function DailyQuizContent({
  result,
  resumable,
  history,
  starting,
  onStart,
}: {
  result: Extract<DailyQuizLoadResult, { status: 'ready' }>;
  resumable: ResumedAttempt[];
  history: AttemptHistoryItem[];
  starting: boolean;
  onStart: (testId: string) => void;
}) {
  const { quiz, notice } = result;
  const resumed = resumable.find((item) => item.test.id === quiz.testId) ?? null;
  const latestCompleted = history
    .filter((item) => item.testId === quiz.testId && item.status === 'submitted')
    .sort((a, b) => {
      const aTime = a.submittedAt ? Date.parse(a.submittedAt) : 0;
      const bTime = b.submittedAt ? Date.parse(b.submittedAt) : 0;
      return bTime - aTime;
    })[0];

  return (
    <>
      {notice ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm"
        >
          <WifiOff className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{quiz.paper}</Badge>
            <Badge variant={quiz.isToday ? 'success' : 'outline'}>
              {quiz.isToday ? "Today's paper" : 'Saved paper'}
            </Badge>
            <Badge variant="outline">{formatQuizDate(quiz.date)}</Badge>
            <Badge variant="outline">Version {quiz.version}</Badge>
          </div>
          <CardTitle className="text-2xl">{quiz.title}</CardTitle>
          <CardDescription>
            {quiz.paper} Daily Quiz for {formatQuizDate(quiz.date)}. Downloaded{' '}
            {formatDateTime(quiz.fetchedAt)}.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <QuizMetric
              label="Questions"
              value={String(quiz.totalQuestions)}
              hint="15 GK + 15 English"
              icon={CalendarDays}
            />
            <QuizMetric
              label="Marks"
              value={String(quiz.totalMarks)}
              hint={`+1 correct · −${formatMarks(quiz.negativeMarks)} wrong`}
              icon={Trophy}
            />
            <QuizMetric
              label="Duration"
              value={formatDuration(quiz.durationSeconds)}
              hint="Deadline is saved automatically"
              icon={Clock}
            />
            <QuizMetric
              label="Paper"
              value={quiz.paper}
              hint="Change it anytime in Settings"
              icon={Languages}
            />
          </div>

          {latestCompleted ? (
            <div className="flex flex-col gap-3 rounded-lg border bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium">Latest attempt completed</p>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {formatMarks(latestCompleted.totalScore ?? 0)} /{' '}
                  {formatMarks(latestCompleted.maxScore ?? quiz.totalMarks)} marks
                  {latestCompleted.percentage !== null
                    ? ` · ${formatPercent(latestCompleted.percentage)}`
                    : ''}
                </p>
              </div>
              <Button variant="outline" asChild>
                <Link to={`/results/${latestCompleted.attemptId}`}>
                  <Trophy />
                  Review result
                </Link>
              </Button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {resumed ? (
              <Button asChild>
                <Link to={`/exam/${resumed.attempt.id}`}>
                  <PlayCircle />
                  Resume quiz
                </Link>
              </Button>
            ) : latestCompleted ? (
              <Button
                variant="outline"
                onClick={() => onStart(quiz.testId)}
                disabled={starting}
              >
                {starting ? <Spinner /> : <Timer />}
                Retake quiz
              </Button>
            ) : (
              <Button onClick={() => onStart(quiz.testId)} disabled={starting}>
                {starting ? <Spinner /> : <PlayCircle />}
                Start quiz
              </Button>
            )}
            {resumed ? (
              <span className="text-sm text-muted-foreground">
                An attempt is in progress. Resume it to keep your saved deadline.
              </span>
            ) : null}
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            Each correct answer awards 1 mark and each incorrect answer deducts{' '}
            {formatMarks(quiz.negativeMarks)} marks. Unanswered questions score zero.
          </p>

          <div className="grid gap-3 md:grid-cols-2">
            {quiz.sections.map((section) => (
              <div key={section.id} className="rounded-lg border p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">{section.title}</h2>
                    {section.description ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {section.description}
                      </p>
                    ) : null}
                  </div>
                  <Badge variant="secondary">
                    <CheckCircle2 className="size-3" />
                    {section.questionCount} questions
                  </Badge>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">
                  {section.totalMarks} marks available · single-choice MCQs
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </>
  );
}
