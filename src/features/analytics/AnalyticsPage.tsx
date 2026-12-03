import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Clock, Filter, Target, TrendingUp, Trophy } from 'lucide-react';
import { useServices } from '@/app/ServicesProvider';
import {
  AccuracyTrendChart,
  ScoreDistributionChart,
  ScoreTrendChart,
  SubjectBarChart,
  TimePerTestChart,
} from '@/components/charts/charts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorPanel, PageHeader, StatCard } from '@/components/ui/feedback';
import { Input, Label, Select } from '@/components/ui/input';
import { PageLoading } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime, formatDuration, formatMarks, formatPercent } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';
import type { AnalyticsData } from '@/services/analyticsService';

export function AnalyticsPage() {
  const user = useCurrentUser();
  const { analytics } = useServices();
  const [testId, setTestId] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { state, reload } = useAsync(
    () =>
      analytics.analytics(user.id, {
        testId: testId === 'all' ? undefined : testId,
        from: from || undefined,
        to: to || undefined,
      }),
    [user.id, testId, from, to],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Every metric and chart is calculated from stored results. Nothing is seeded or mocked."
      />

      <Card>
        <CardContent className="grid gap-3 p-4 md:grid-cols-[1fr_160px_160px_auto]">
          <div className="space-y-1">
            <Label htmlFor="analytics-test" className="text-xs text-muted-foreground">
              Test
            </Label>
            <Select
              id="analytics-test"
              value={testId}
              onChange={(event) => setTestId(event.target.value)}
            >
              <option value="all">All tests</option>
              {state.status === 'success'
                ? state.data.tests.map((test) => (
                    <option key={test.id} value={test.id}>
                      {test.title}
                    </option>
                  ))
                : null}
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="analytics-from" className="text-xs text-muted-foreground">
              From
            </Label>
            <Input
              id="analytics-from"
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => setFrom(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="analytics-to" className="text-xs text-muted-foreground">
              To
            </Label>
            <Input
              id="analytics-to"
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => setTo(event.target.value)}
            />
          </div>
          <div className="flex items-end">
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                setTestId('all');
                setFrom('');
                setTo('');
              }}
            >
              <Filter />
              Reset
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'loading' ? <PageLoading label="Calculating analytics…" /> : null}
      {state.status === 'error' ? <ErrorPanel message={state.message} onRetry={reload} /> : null}

      {state.status === 'success' ? (
        <AnalyticsContent data={state.data} />
      ) : null}
    </div>
  );
}

function AnalyticsContent({
  data,
}: {
  data: AnalyticsData;
}) {
  if (data.attemptCount === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No results for this selection"
        description="Submit an attempt matching these filters, or clear the filters to include all history."
        action={
          <Button asChild>
            <Link to="/tests">Browse tests</Link>
          </Button>
        }
      />
    );
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Attempts" value={data.attemptCount} icon={BarChart3} />
        <StatCard
          label="Average score"
          value={formatPercent(data.averagePercentage)}
          hint={`Weighted ${formatPercent(data.weightedPercentage)}`}
          icon={TrendingUp}
        />
        <StatCard
          label="Highest"
          value={formatPercent(data.highestPercentage)}
          hint={`Lowest ${formatPercent(data.lowestPercentage)}`}
          icon={Trophy}
        />
        <StatCard
          label="Answer accuracy"
          value={formatPercent(data.accuracy)}
          hint={`Attempt mean ${formatPercent(data.averageAttemptAccuracy)}`}
          icon={Target}
        />
        <StatCard
          label="Time on tests"
          value={formatDuration(data.totalTimeSeconds)}
          hint={`Across ${data.timePerTest.length} test${data.timePerTest.length === 1 ? '' : 's'}`}
          icon={Clock}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Improvement and regression</CardTitle>
            <CardDescription>
              The latest filtered attempt compared with the one before it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.progress.latestPercentage === null ? (
              <p className="py-6 text-sm text-muted-foreground">No attempts in this selection.</p>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-3xl font-semibold">
                    {formatPercent(data.progress.latestPercentage)}
                  </span>
                  <Badge
                    variant={
                      data.progress.direction === 'improved'
                        ? 'success'
                        : data.progress.direction === 'declined'
                          ? 'destructive'
                          : 'secondary'
                    }
                  >
                    {data.progress.latestDelta === null
                      ? 'No previous attempt'
                      : `${signedPoints(data.progress.latestDelta)} vs previous`}
                  </Badge>
                </div>
                <div className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
                  <p>
                    Previous:{' '}
                    <span className="font-medium text-foreground">
                      {data.progress.previousPercentage === null
                        ? '—'
                        : formatPercent(data.progress.previousPercentage)}
                    </span>
                  </p>
                  <p>
                    Since first:{' '}
                    <span className="font-medium text-foreground">
                      {data.progress.overallDelta === null
                        ? '—'
                        : signedPoints(data.progress.overallDelta)}
                    </span>
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  Percentage-point changes use submitted attempts only, in submission order.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Response breakdown</CardTitle>
            <CardDescription>Correct, incorrect, and unanswered across the selection.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div>
                <p className="text-2xl font-semibold text-success">{data.totals.correct}</p>
                <p className="text-xs text-muted-foreground">Correct</p>
              </div>
              <div>
                <p className="text-2xl font-semibold text-destructive">{data.totals.incorrect}</p>
                <p className="text-xs text-muted-foreground">Incorrect</p>
              </div>
              <div>
                <p className="text-2xl font-semibold text-muted-foreground">
                  {data.totals.unanswered}
                </p>
                <p className="text-xs text-muted-foreground">Unanswered</p>
              </div>
            </div>
            <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-secondary" aria-hidden>
              <div
                className="h-full bg-success"
                style={{ width: `${responseShare(data.totals.correct, data.totals)}%` }}
              />
              <div
                className="h-full bg-destructive"
                style={{ width: `${responseShare(data.totals.incorrect, data.totals)}%` }}
              />
              <div
                className="h-full bg-muted-foreground/40"
                style={{ width: `${responseShare(data.totals.unanswered, data.totals)}%` }}
              />
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Accuracy counts only attempted answers; unanswered questions are shown separately.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="text-base">Score progression</CardTitle>
            <CardDescription>Percentage over the filtered attempts, oldest to newest.</CardDescription>
          </CardHeader>
          <CardContent>
            <ScoreTrendChart data={data.scoreTrend} />
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Accuracy progression</CardTitle>
            <CardDescription>Correct answers as a share of attempted questions.</CardDescription>
          </CardHeader>
          <CardContent>
            <AccuracyTrendChart data={data.accuracyTrend} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Subject performance</CardTitle>
            <CardDescription>
              Pooled accuracy by subject, with average and weighted attempt scores.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.subjectPerformance.length > 0 ? (
              <SubjectBarChart data={data.subjectPerformance} />
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No subject data available for this selection.
              </p>
            )}
            <div className="mt-3 space-y-2">
              {data.subjectPerformance.map((subject) => (
                <div
                  key={subject.subject}
                  className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                >
                  <span className="font-medium">{subject.subject}</span>
                  <span className="text-right text-muted-foreground">
                    {subject.attempts} attempt{subject.attempts === 1 ? '' : 's'} ·{' '}
                    {formatPercent(subject.accuracy)} accuracy ·{' '}
                    {formatPercent(subject.weightedPercentage)} weighted
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Score distribution</CardTitle>
            <CardDescription>How many filtered attempts fall into each score band.</CardDescription>
          </CardHeader>
          <CardContent>
            <ScoreDistributionChart data={data.scoreDistribution} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Time per test</CardTitle>
            <CardDescription>Average time taken for each test in the selection.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.timePerTest.length > 0 ? (
              <TimePerTestChart data={data.timePerTest} />
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No timing data available for this selection.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Topics needing attention</CardTitle>
            <CardDescription>Lowest accuracy topic tags in the filtered attempts.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.weakTopics.length > 0 ? (
              <div className="space-y-3">
                {data.weakTopics.map((topic) => (
                  <div key={topic.topic} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-medium">{topic.topic}</span>
                      <Badge variant={topic.accuracy < 50 ? 'destructive' : 'warning'}>
                        {formatPercent(topic.accuracy)}
                      </Badge>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full rounded-full bg-warning"
                        style={{ width: `${Math.max(2, topic.accuracy)}%` }}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {topic.correct} correct of {topic.correct + topic.incorrect} attempted ·{' '}
                      {topic.incorrect} incorrect · {topic.unanswered} unanswered
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Topic tags will appear here once questions with tags have been attempted.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Filtered attempts</CardTitle>
          <CardDescription>All attempts used to build these charts, newest first.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Test</TableHead>
                <TableHead>Submitted</TableHead>
                <TableHead>Score</TableHead>
                <TableHead>Accuracy</TableHead>
                <TableHead>Time</TableHead>
                <TableHead>Change</TableHead>
                <TableHead className="text-right">Result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.attempts
                .slice()
                .reverse()
                .map((point) => (
                  <TableRow key={point.attemptId}>
                    <TableCell>
                      <p className="font-medium">{point.testTitle}</p>
                      <p className="text-xs text-muted-foreground">version {point.testVersion}</p>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDateTime(point.date)}
                    </TableCell>
                    <TableCell>
                      <p>{formatPercent(point.percentage)}</p>
                      <p className="text-xs text-muted-foreground">
                        {point.totalScore} / {point.maxScore}
                      </p>
                    </TableCell>
                    <TableCell>{formatPercent(point.accuracy)}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDuration(point.timeTakenSeconds)}
                    </TableCell>
                    <TableCell
                      className={
                        point.deltaPercentage === null
                          ? 'text-muted-foreground'
                          : point.deltaPercentage > 0
                            ? 'text-success'
                            : point.deltaPercentage < 0
                              ? 'text-destructive'
                              : 'text-muted-foreground'
                      }
                    >
                      {point.deltaPercentage === null ? '—' : signedPoints(point.deltaPercentage)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" asChild>
                        <Link to={`/results/${point.attemptId}`}>Review</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}

function signedPoints(value: number): string {
  return `${value > 0 ? '+' : ''}${formatMarks(value)} pts`;
}

function responseShare(
  count: number,
  totals: { correct: number; incorrect: number; unanswered: number },
): number {
  const total = totals.correct + totals.incorrect + totals.unanswered;
  return total > 0 ? (count / total) * 100 : 0;
}
