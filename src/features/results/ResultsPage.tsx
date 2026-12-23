import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  Flag,
  History,
  RotateCcw,
  Target,
  Trophy,
  XCircle,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { useServices } from '@/app/ServicesProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorPanel, PageHeader, StatCard } from '@/components/ui/feedback';
import { PageLoading, Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type {
  AttemptHistoryItem,
  AttemptResultRecord,
  AttemptWithContext,
} from '@/domain/entities';
import { errorMessage } from '@/domain/errors';
import { isPassed } from '@/domain/scoring';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime, formatDuration, formatMarks, formatPercent } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';
import { QuestionReview } from '@/features/exam/QuestionView';
import { cn } from '@/lib/cn';
import { findPreviousAttempt } from './comparison';
import { ExportResultButton } from './ExportResultButton';
import {
  buildReviewCounts,
  filterReviewQuestions,
  type ReviewFilter,
} from './reviewFilters';

export function ResultsPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const user = useCurrentUser();
  const { exam } = useServices();
  const navigate = useNavigate();
  const [retaking, setRetaking] = useState(false);
  const [filter, setFilter] = useState<ReviewFilter>('all');

  const { state, reload } = useAsync(async () => {
    if (!attemptId) throw new Error('A result id is required');
    const [result, context, history] = await Promise.all([
      exam.getResult(user.id, attemptId),
      exam.getAttempt(user.id, attemptId),
      exam.history(user.id),
    ]);
    return {
      result,
      context,
      previous: findPreviousAttempt(history, {
        attemptId,
        testId: result.testId,
        submittedAt: result.createdAt,
      }),
    };
  }, [attemptId, user.id]);

  async function retake(testId: string) {
    setRetaking(true);
    try {
      const started = await exam.startOrResume(user.id, testId);
      navigate(`/exam/${started.attemptId}`);
    } catch (error) {
      toast.error(errorMessage(error));
      setRetaking(false);
    }
  }

  if (state.status === 'loading') {
    return <PageLoading label="Loading your result…" />;
  }
  if (state.status === 'error') {
    return <ErrorPanel message={state.message} onRetry={reload} />;
  }

  return (
    <ResultsContent
      result={state.data.result}
      context={state.data.context}
      previous={state.data.previous}
      filter={filter}
      onFilterChange={setFilter}
      onRetake={retake}
      retaking={retaking}
    />
  );
}

function ResultsContent({
  result,
  context,
  previous,
  filter,
  onFilterChange,
  onRetake,
  retaking,
}: {
  result: AttemptResultRecord;
  context: AttemptWithContext;
  previous: AttemptHistoryItem | null;
  filter: ReviewFilter;
  onFilterChange: (filter: ReviewFilter) => void;
  onRetake: (testId: string) => void;
  retaking: boolean;
}) {
  const answersById = useMemo(
    () => new Map(context.answers.map((answer) => [answer.questionSnapshot.id, answer])),
    [context.answers],
  );
  const resultsById = useMemo(
    () => new Map(result.questionResults.map((item) => [item.questionId, item])),
    [result.questionResults],
  );
  const passed = isPassed(result.percentage, result.totalScore, context.test.passingMarks);
  const previousDelta =
    previous && previous.percentage !== null
      ? Math.round((result.percentage - previous.percentage) * 100) / 100
      : null;

  const counts = useMemo(
    () => buildReviewCounts(result.questionResults, context.answers),
    [result.questionResults, context.answers],
  );

  const visibleQuestions = useMemo(
    () => filterReviewQuestions(context.questions, resultsById, answersById, filter),
    [context.questions, resultsById, answersById, filter],
  );

  return (
    <div className="min-w-0 space-y-6">
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
          <Link to="/history">
            <ArrowLeft />
            Attempt history
          </Link>
        </Button>
        <PageHeader
          title="Result and review"
          description={`${context.test.title} · version ${context.testVersion.version} · submitted ${formatDateTime(result.createdAt)}`}
          actions={
            <>
              <Button variant="outline" asChild>
                <Link to={`/tests/${context.test.id}`}>
                  <ClipboardList />
                  Test details
                </Link>
              </Button>
              <ExportResultButton attemptId={result.attemptId} />
              <Button onClick={() => onRetake(context.test.id)} disabled={retaking}>
                {retaking ? <Spinner /> : <RotateCcw />}
                Retake test
              </Button>
            </>
          }
        />
      </div>

      <Card
        className={cn(
          'overflow-hidden border-2',
          passed ? 'border-success/40 bg-success/5' : 'border-warning/40 bg-warning/5',
        )}
      >
        <CardContent className="grid min-w-0 gap-5 p-5 sm:grid-cols-[auto_1fr] sm:items-center sm:p-6">
          <div
            className={cn(
              'flex size-24 flex-col items-center justify-center rounded-2xl text-center',
              passed ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning',
            )}
          >
            <span className="text-2xl font-bold leading-none">{formatMarks(result.percentage)}%</span>
            <span className="mt-1 text-[11px] font-semibold uppercase tracking-wide">
              {passed ? 'Passed' : 'Below pass mark'}
            </span>
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold">
                {formatMarks(result.totalScore)} / {formatMarks(result.maxScore)} marks
              </h2>
              {passed ? (
                <Badge variant="success">
                  <CheckCircle2 className="size-3" /> Passed
                </Badge>
              ) : (
                <Badge variant="warning">
                  <XCircle className="size-3" /> Not passed
                </Badge>
              )}
              <Badge variant="outline">
                Submitted {context.attempt.submittedVia === 'timer' ? 'by timer' : 'manually'}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              {result.correctCount} correct · {result.incorrectCount} incorrect ·{' '}
              {result.unansweredCount} unanswered. This result is permanent; re-attempting creates a
              new attempt and leaves this one unchanged.
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Clock className="size-3.5" />
                {formatDuration(result.timeTakenSeconds)} of{' '}
                {formatDuration(context.attempt.durationSeconds)} allotted
              </span>
              <span className="flex items-center gap-1.5">
                <History className="size-3.5" />
                Started {formatDateTime(context.attempt.startedAt)}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Accuracy" value={formatPercent(result.accuracy)} hint="Correct ÷ attempted" icon={Target} />
        <StatCard label="Correct" value={result.correctCount} hint={`of ${result.questionResults.length} questions`} icon={CheckCircle2} />
        <StatCard label="Incorrect" value={result.incorrectCount} hint="Attempted answers that lost marks" icon={XCircle} />
        <StatCard label="Unanswered" value={result.unansweredCount} hint="No answer was stored" icon={ClipboardList} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="size-4" /> Previous attempt
          </CardTitle>
          <CardDescription>
            Comparison with your latest earlier submission of this test.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {previous ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1">
                <p className="text-sm font-medium text-muted-foreground">Previous score</p>
                <p className="text-2xl font-semibold tracking-tight">
                  {formatMarks(previous.percentage ?? 0)}%
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatMarks(previous.totalScore ?? 0)} / {formatMarks(previous.maxScore ?? 0)}{' '}
                  marks · version {previous.testVersion}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-muted-foreground">Change</p>
                <p
                  className={cn(
                    'text-2xl font-semibold tracking-tight',
                    previousDelta !== null && previousDelta > 0
                      ? 'text-success'
                      : previousDelta !== null && previousDelta < 0
                        ? 'text-destructive'
                        : 'text-muted-foreground',
                  )}
                >
                  {previousDelta !== null && previousDelta > 0 ? '+' : ''}
                  {formatMarks(previousDelta ?? 0)}%
                </p>
                <p className="text-xs text-muted-foreground">
                  Percentage points vs this attempt
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-muted-foreground">Previous accuracy</p>
                <p className="text-2xl font-semibold tracking-tight">
                  {previous.accuracy === null ? '—' : formatPercent(previous.accuracy)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Submitted {previous.submittedAt ? formatDateTime(previous.submittedAt) : '—'}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              This is the first submitted attempt for this test. Future attempts will be
              compared here.
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Trophy className="size-4" /> Section performance
            </CardTitle>
            <CardDescription>Score and outcome by section in the attempted version.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {result.sectionStats.map((section) => {
              const ratio = section.maxScore > 0 ? (section.score / section.maxScore) * 100 : 0;
              return (
                <div key={section.sectionId} className="space-y-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1 text-sm">
                    <span className="min-w-0 flex-1 font-medium break-words">{section.title}</span>
                    <span className="shrink-0 text-muted-foreground">
                      {formatMarks(section.score)} / {formatMarks(section.maxScore)} ({formatPercent(ratio)})
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-secondary">
                    <div
                      className={cn(
                        'h-full rounded-full',
                        ratio >= 50 ? 'bg-success' : ratio > 0 ? 'bg-warning' : 'bg-destructive',
                      )}
                      style={{ width: `${Math.max(0, Math.min(100, ratio))}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {section.correct} correct · {section.incorrect} incorrect · {section.unanswered}{' '}
                    unanswered
                  </p>
                </div>
              );
            })}
            {result.sectionStats.length === 0 ? (
              <p className="text-sm text-muted-foreground">No section statistics were recorded.</p>
            ) : null}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="size-4" /> Topic performance
            </CardTitle>
            <CardDescription>Accuracy by question tag, weakest first.</CardDescription>
          </CardHeader>
          <CardContent>
            {result.topicStats.length > 0 ? (
              <>
                <ul className="space-y-3 sm:hidden">
                  {result.topicStats.map((topic) => (
                    <li key={topic.topic} className="rounded-lg border bg-background p-3 text-sm">
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0 flex-1 font-medium break-words">{topic.topic}</span>
                        <span className="shrink-0 font-semibold">
                          {topic.total > 0 ? formatPercent((topic.correct / topic.total) * 100) : '—'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {topic.correct} of {topic.total} correct · {formatMarks(topic.score)} /{' '}
                        {formatMarks(topic.maxScore)} marks
                      </p>
                    </li>
                  ))}
                </ul>
                <div className="hidden sm:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Topic</TableHead>
                        <TableHead>Questions</TableHead>
                        <TableHead>Correct</TableHead>
                        <TableHead>Score</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {result.topicStats.map((topic) => (
                        <TableRow key={topic.topic}>
                          <TableCell className="font-medium">{topic.topic}</TableCell>
                          <TableCell>{topic.total}</TableCell>
                          <TableCell>
                            {topic.correct}
                            <span className="text-muted-foreground">
                              {' '}
                              / {topic.total} ({topic.total > 0 ? formatPercent((topic.correct / topic.total) * 100) : '—'})
                            </span>
                          </TableCell>
                          <TableCell>
                            {formatMarks(topic.score)} / {formatMarks(topic.maxScore)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            ) : (
              <p className="py-6 text-sm text-muted-foreground">
                Questions without tags are grouped under General.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="gap-3 border-b pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <CardTitle className="text-base">Question review</CardTitle>
              <CardDescription>
                Answers, correct options, and explanations from the snapshot used for scoring.
              </CardDescription>
            </div>
            <Tabs value={filter} onValueChange={(value) => onFilterChange(value as ReviewFilter)}>
              <TabsList className="flex h-auto w-full max-w-full flex-wrap">
                <TabsTrigger value="all">
                  All <span className="ml-1 text-xs text-muted-foreground">{counts.all}</span>
                </TabsTrigger>
                <TabsTrigger value="correct">
                  Correct <span className="ml-1 text-xs text-muted-foreground">{counts.correct}</span>
                </TabsTrigger>
                <TabsTrigger value="incorrect">
                  Incorrect <span className="ml-1 text-xs text-muted-foreground">{counts.incorrect}</span>
                </TabsTrigger>
                <TabsTrigger value="unanswered">
                  Unanswered <span className="ml-1 text-xs text-muted-foreground">{counts.unanswered}</span>
                </TabsTrigger>
                <TabsTrigger value="marked">
                  Marked <span className="ml-1 text-xs text-muted-foreground">{counts.marked}</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 pt-5">
          {visibleQuestions.length > 0 ? (
            visibleQuestions.map((question) => {
              const answer = answersById.get(question.id)?.answer ?? null;
              const questionResult = resultsById.get(question.id);
              const correct = questionResult ? questionResult.status === 'correct' : null;
              return (
                <details
                  key={question.id}
                  className="group rounded-lg border bg-card open:shadow-sm"
                >
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 p-4 text-sm [&::-webkit-details-marker]:hidden">
                    <span className="flex size-7 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                      {question.position + 1}
                    </span>
                    <span className="min-w-0 flex-1 break-words font-medium">
                      {question.sectionTitle} · {question.type.replace(/_/g, ' ')}
                    </span>
                    {answersById.get(question.id)?.isMarked ? (
                      <Badge variant="outline">
                        <Flag className="size-3" /> Marked
                      </Badge>
                    ) : null}
                    {questionResult ? (
                      <Badge
                        variant={
                          questionResult.status === 'correct'
                            ? 'success'
                            : questionResult.status === 'incorrect'
                              ? 'destructive'
                              : 'outline'
                        }
                      >
                        {questionResult.status}
                      </Badge>
                    ) : null}
                    <span className="text-xs text-muted-foreground">
                      {formatMarks(questionResult?.marksAwarded ?? 0)} / {formatMarks(question.marks)}
                    </span>
                  </summary>
                  <div className="space-y-4 border-t p-4 sm:p-5">
                    <QuestionReview question={question} answer={answer} correct={correct} />
                  </div>
                </details>
              );
            })
          ) : (
            <EmptyState
              icon={CheckCircle2}
              title="No questions in this filter"
              description="Choose another filter to see the remaining questions in this attempt."
              className="border-0 bg-transparent"
            />
          )}
          <p className="pt-2 text-xs text-muted-foreground">
            The question wording, options, and explanations above come from the immutable attempt
            snapshot, even if a newer version of this test has since been imported.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
