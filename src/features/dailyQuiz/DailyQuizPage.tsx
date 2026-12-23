import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  History,
  Languages,
  PlayCircle,
  RefreshCw,
  Timer,
  Trophy,
  WifiOff,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { useServices } from '@/app/ServicesProvider';
import type { AttemptHistoryItem, ResumedAttempt } from '@/domain/entities';
import type {
  DailyQuizArchiveItem,
  DailyQuizArchiveSection,
  DailyQuizLoadResult,
} from '@/services/dailyQuizService';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorPanel, PageHeader } from '@/components/ui/feedback';
import { PageLoading, Spinner } from '@/components/ui/spinner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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

const SECTION_SHORT_LABELS: Record<string, string> = {
  'General Knowledge': 'GK',
  English: 'English',
  'General Agriculture': 'Gen. Agriculture',
  'Quantitative Aptitude': 'QA',
};

function sectionQuestionHint(
  sections: ReadonlyArray<{ title: string; questionCount: number }>,
): string {
  return sections
    .map(
      (section) =>
        `${section.questionCount} ${SECTION_SHORT_LABELS[section.title] ?? section.title}`,
    )
    .join(' + ');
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
  const [startingArchiveKey, setStartingArchiveKey] = useState<string | null>(null);

  const { state, reload } = useAsync(async () => {
    const paper = user.targetPaper ?? undefined;
    const [result, resumable, history, archive] = await Promise.all([
      dailyQuiz.loadForUser(user.id, { paper }),
      exam.resumable(user.id),
      exam.history(user.id),
      dailyQuiz
        .listArchive({ preferredPaper: paper })
        .then((sections) => ({ sections, error: null as string | null }))
        .catch((caught: unknown) => ({ sections: [], error: errorMessage(caught) })),
    ]);
    return { result, resumable, history, archive };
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

  async function startPreviousQuiz(item: DailyQuizArchiveItem) {
    const key = `${item.date}|${item.paper}`;
    setStartingArchiveKey(key);
    try {
      const loaded = await dailyQuiz.loadForUser(user.id, {
        date: item.date,
        paper: item.paper,
      });
      if (loaded.status !== 'ready') {
        toast.error(loaded.message);
        setStartingArchiveKey(null);
        return;
      }
      const started = await exam.startOrResume(user.id, loaded.quiz.testId);
      navigate(`/exam/${started.attemptId}`);
    } catch (error) {
      toast.error(errorMessage(error));
      setStartingArchiveKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Quiz"
        description="A fresh single-choice paper every day: +1 for a correct answer and −0.25 for a wrong one."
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
        <>
          {state.data.result.status === 'unavailable' ? (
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
          )}

          <PreviousQuizzes
            sections={state.data.archive.sections}
            error={state.data.archive.error}
            resumable={state.data.resumable}
            history={state.data.history}
            todayQuiz={
              state.data.result.status === 'ready'
                ? { date: state.data.result.quiz.date, paper: state.data.result.quiz.paper }
                : null
            }
            startingKey={startingArchiveKey}
            onStart={(item) => void startPreviousQuiz(item)}
            onRetry={reload}
          />
        </>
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
              hint={sectionQuestionHint(quiz.sections)}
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

function PreviousQuizzes({
  sections,
  error,
  resumable,
  history,
  todayQuiz,
  startingKey,
  onStart,
  onRetry,
}: {
  sections: DailyQuizArchiveSection[];
  error: string | null;
  resumable: ResumedAttempt[];
  history: AttemptHistoryItem[];
  todayQuiz: { date: string; paper: string } | null;
  startingKey: string | null;
  onStart: (item: DailyQuizArchiveItem) => void;
  onRetry: () => void;
}) {
  const [activeSection, setActiveSection] = useState<string | null>(null);

  const visibleSections = sections
    .map((section) => ({
      ...section,
      quizzes: section.quizzes.filter(
        (item) =>
          !(
            todayQuiz &&
            item.date === todayQuiz.date &&
            item.paper.toLowerCase() === todayQuiz.paper.toLowerCase()
          ),
      ),
    }))
    .filter((section) => section.quizzes.length > 0);

  const resumableByTest = new Map<string, ResumedAttempt>();
  for (const item of resumable) resumableByTest.set(item.test.id, item);

  const latestCompletedByTest = new Map<string, AttemptHistoryItem>();
  for (const item of history) {
    if (item.status !== 'submitted') continue;
    const existing = latestCompletedByTest.get(item.testId);
    const itemTime = item.submittedAt ? Date.parse(item.submittedAt) : 0;
    const existingTime = existing?.submittedAt ? Date.parse(existing.submittedAt) : 0;
    if (!existing || itemTime > existingTime) latestCompletedByTest.set(item.testId, item);
  }

  const currentSectionId = visibleSections.some((section) => section.id === activeSection)
    ? (activeSection as string)
    : (visibleSections[0]?.id ?? '');

  return (
    <section className="space-y-3" aria-labelledby="previous-quizzes-heading">
      <div>
        <h2
          id="previous-quizzes-heading"
          className="flex items-center gap-2 text-base font-semibold"
        >
          <History className="size-4" aria-hidden="true" />
          Previous quizzes
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Earlier papers are grouped automatically by paper name. Pick a section and take any
          quiz.
        </p>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm"
        >
          <span>Could not load previous quizzes: {error}</span>
          <Button size="sm" variant="outline" onClick={onRetry}>
            <RefreshCw />
            Retry
          </Button>
        </div>
      ) : null}

      {!error && visibleSections.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          Previous quizzes will appear here once papers have been published.
        </p>
      ) : null}

      {visibleSections.length > 0 ? (
        <Tabs value={currentSectionId} onValueChange={setActiveSection}>
          <TabsList className="h-auto flex-wrap justify-start">
            {visibleSections.map((section) => (
              <TabsTrigger key={section.id} value={section.id} className="gap-1.5">
                {section.title}
                <span className="text-[10px] font-normal text-muted-foreground">
                  {section.quizzes.length}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
          {visibleSections.map((section) => (
            <TabsContent key={section.id} value={section.id} className="mt-3">
              <div className="divide-y rounded-lg border">
                {section.quizzes.map((item) => {
                  const key = `${item.date}|${item.paper}`;
                  const resumed = item.testId ? resumableByTest.get(item.testId) : undefined;
                  const completed = item.testId
                    ? latestCompletedByTest.get(item.testId)
                    : undefined;
                  const busy = startingKey === key;
                  return (
                    <div
                      key={key}
                      className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-medium">{item.title}</p>
                          {item.isToday ? <Badge variant="success">Today</Badge> : null}
                          {resumed ? <Badge variant="warning">In progress</Badge> : null}
                          {!resumed && completed ? (
                            <Badge variant="outline">Completed</Badge>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {item.paper} · {formatQuizDate(item.date)} · v{item.revision}
                          {completed
                            ? ` · ${formatMarks(completed.totalScore ?? 0)}/${formatMarks(completed.maxScore ?? 30)} marks`
                            : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {resumed ? (
                          <Button size="sm" asChild>
                            <Link to={`/exam/${resumed.attempt.id}`}>
                              <PlayCircle />
                              Resume
                            </Link>
                          </Button>
                        ) : (
                          <>
                            {completed ? (
                              <Button size="sm" variant="ghost" asChild>
                                <Link to={`/results/${completed.attemptId}`}>
                                  <Trophy />
                                  Result
                                </Link>
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant={completed ? 'outline' : 'default'}
                              onClick={() => onStart(item)}
                              disabled={busy}
                            >
                              {busy ? <Spinner /> : <PlayCircle />}
                              {completed ? 'Retake' : 'Start'}
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </TabsContent>
          ))}
        </Tabs>
      ) : null}
    </section>
  );
}
