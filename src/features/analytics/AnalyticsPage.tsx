import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Clock, Filter, Target, TrendingUp, Trophy } from 'lucide-react';
import { useServices } from '@/app/ServicesProvider';
import { AccuracyTrendChart, ScoreTrendChart, SubjectBarChart } from '@/components/charts/charts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorPanel, PageHeader, StatCard } from '@/components/ui/feedback';
import { Input, Label, Select } from '@/components/ui/input';
import { PageLoading } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAsync } from '@/hooks/useAsync';
import { formatDuration, formatPercent } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';
import type { AnalyticsData } from '@/services/analyticsService';

export function AnalyticsPage() {
  const user = useCurrentUser();
  const { analytics, testLibrary } = useServices();
  const [testId, setTestId] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { state, reload } = useAsync(async () => {
    const [data, tests] = await Promise.all([
      analytics.analytics(user.id, {
        testId: testId === 'all' ? undefined : testId,
        from: from || undefined,
        to: to || undefined,
      }),
      testLibrary.list(user.id, { includeArchived: true }),
    ]);
    return { data, tests };
  }, [user.id, testId, from, to]);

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
        <AnalyticsContent data={state.data.data} />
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
          icon={TrendingUp}
        />
        <StatCard
          label="Highest"
          value={formatPercent(data.highestPercentage)}
          hint={`Lowest ${formatPercent(data.lowestPercentage)}`}
          icon={Trophy}
        />
        <StatCard
          label="Average accuracy"
          value={formatPercent(data.averageAccuracy)}
          icon={Target}
        />
        <StatCard
          label="Time on tests"
          value={formatDuration(data.totalTimeSeconds)}
          icon={Clock}
        />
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
            <CardDescription>Average percentage by subject across the filtered attempts.</CardDescription>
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
                  className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
                >
                  <span className="font-medium">{subject.subject}</span>
                  <span className="text-muted-foreground">
                    {subject.attempts} attempt{subject.attempts === 1 ? '' : 's'} ·{' '}
                    {formatPercent(subject.accuracy)} accuracy
                  </span>
                </div>
              ))}
            </div>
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
                      {topic.correct} of {topic.total} correct · {topic.incorrect} incorrect ·{' '}
                      {topic.unanswered} unanswered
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
          <CardDescription>The same result rows used to build these charts.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Test</TableHead>
                <TableHead>Score</TableHead>
                <TableHead>Accuracy</TableHead>
                <TableHead>Time</TableHead>
                <TableHead className="text-right">Result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.scoreTrend
                .slice()
                .reverse()
                .map((point, index) => (
                  <TableRow key={`${point.date}-${index}`}>
                    <TableCell className="font-medium">{point.testTitle}</TableCell>
                    <TableCell>{formatPercent(point.percentage)}</TableCell>
                    <TableCell>{formatPercent(point.accuracy)}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(point.date).toLocaleString()}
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
