import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  Clock,
  FileText,
  History,
  PauseCircle,
  PlayCircle,
  Target,
  Trophy,
  Upload,
} from 'lucide-react';
import { useServices } from '@/app/ServicesProvider';
import { ScoreTrendChart, SubjectBarChart } from '@/components/charts/charts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorPanel, PageHeader, StatCard } from '@/components/ui/feedback';
import { PageLoading } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime, formatPercent } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';
import type { DashboardData } from '@/services/analyticsService';

export function DashboardPage() {
  const user = useCurrentUser();
  const { analytics } = useServices();
  const { state, reload } = useAsync(() => analytics.dashboard(user.id), [user.id]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${user.username}`}
        description="Your local progress, resume points, and study priorities â€” all derived from persisted attempts."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/tests">
                <BookOpenCheck />
                Browse tests
              </Link>
            </Button>
            <Button asChild>
              <Link to="/import">
                <Upload />
                Import a test
              </Link>
            </Button>
            <Button variant="ghost" asChild>
              <Link to="/design-preview">
                <ArrowRight />
                UI preview
              </Link>
            </Button>
          </>
        }
      />

      {state.status === 'loading' ? <PageLoading label="Loading your dashboardâ€¦" /> : null}
      {state.status === 'error' ? <ErrorPanel message={state.message} onRetry={reload} /> : null}

      {state.status === 'success' ? (
        <DashboardContent data={state.data} />
      ) : null}
    </div>
  );
}

function DashboardContent({
  data,
}: {
  data: DashboardData;
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Available tests" value={data.testCount} hint="Active, non-archived tests" icon={FileText} />
        <StatCard
          label="Tests completed"
          value={data.completedTestCount}
          hint={`${data.completedCount} submitted attempt${data.completedCount === 1 ? '' : 's'}`}
          icon={Target}
        />
        <StatCard
          label="Attempts"
          value={data.attemptCount}
          hint={`${data.completedCount} submitted Â· ${data.resumeAttempts.length} in progress`}
          icon={BookOpenCheck}
        />
        <StatCard
          label="Average score"
          value={formatPercent(data.averagePercentage)}
          hint="Each attempt weighted equally"
          icon={BarChart3}
        />
        <StatCard
          label="Weighted score"
          value={formatPercent(data.weightedPercentage)}
          hint="Pooled marks earned Ã· possible"
          icon={BarChart3}
        />
        <StatCard
          label="Highest score"
          value={formatPercent(data.highestPercentage)}
          hint="Personal best percentage"
          icon={Trophy}
        />
        <StatCard
          label="Answer accuracy"
          value={formatPercent(data.accuracy)}
          hint={`Correct Ã· attempted Â· attempt mean ${formatPercent(data.averageAttemptAccuracy)}`}
          icon={Target}
        />
        <StatCard
          label="In progress"
          value={data.resumeAttempts.length}
          hint="Attempts waiting to be resumed"
          icon={Clock}
        />
      </div>

      {data.resumeAttempts.length > 0 ? (
        <Card className="border-primary/30 bg-primary/5">
          <CardHeader>
            <CardTitle className="text-base">Resume an interrupted attempt</CardTitle>
            <CardDescription>
              The deadline is stored in the database. Running attempts keep counting down; paused
              attempts keep their remaining time until you resume.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            {data.resumeAttempts.map(({ attempt, test }) => (
              <div
                key={attempt.id}
                className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="truncate text-sm font-medium">{test.title}</p>
                    {attempt.pausedAt ? (
                      <Badge variant="secondary" className="shrink-0">
                        <PauseCircle className="size-3" />
                        Paused
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {attempt.pausedAt
                      ? `Paused ${formatDateTime(attempt.pausedAt)} · timer stopped`
                      : `Started ${formatDateTime(attempt.startedAt)} · deadline ${formatDateTime(attempt.deadlineAt)}`}
                  </p>
                </div>
                <Button size="sm" asChild>
                  <Link to={`/exam/${attempt.id}`}>
                    <PlayCircle />
                    Resume
                  </Link>
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="text-base">Score trend</CardTitle>
            <CardDescription>Percentage across your most recent submitted attempts.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.scoreTrend.length > 0 ? (
              <ScoreTrendChart data={data.scoreTrend} />
            ) : (
              <EmptyState
                icon={BarChart3}
                title="No submitted attempts yet"
                description="Complete a test to start building your score trend and accuracy history."
                action={
                  <Button asChild>
                    <Link to="/tests">Choose a test</Link>
                  </Button>
                }
                className="border-0 bg-transparent py-8"
              />
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Weakest topics</CardTitle>
            <CardDescription>Topic tags with the lowest accuracy across submitted attempts.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.weakTopics.length > 0 ? (
              <ul className="space-y-3">
                {data.weakTopics.map((topic) => (
                  <li key={topic.topic} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate font-medium">{topic.topic}</span>
                      <span className="text-muted-foreground">{formatPercent(topic.accuracy)}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full rounded-full bg-warning"
                        style={{ width: `${Math.max(2, topic.accuracy)}%` }}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {topic.correct} correct of {topic.correct + topic.incorrect} attempted Â·{' '}
                      {topic.unanswered} unanswered
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-sm text-muted-foreground">
                Topic accuracy appears after you submit an attempt with tagged questions.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Subject performance</CardTitle>
            <CardDescription>
              Average attempt percentage by the subject recorded with each version.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.subjectPerformance.length > 0 ? (
              <SubjectBarChart data={data.subjectPerformance} />
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Subject performance appears after you submit an attempt.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Quick access</CardTitle>
            <CardDescription>Jump straight to the next thing you need.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            <Button variant="outline" className="justify-start" asChild>
              <Link to="/tests">
                <BookOpenCheck />
                Browse tests
              </Link>
            </Button>
            <Button variant="outline" className="justify-start" asChild>
              <Link to="/analytics">
                <BarChart3 />
                Analytics
              </Link>
            </Button>
            <Button variant="outline" className="justify-start" asChild>
              <Link to="/history">
                <History />
                Attempt history
              </Link>
            </Button>
            <Button variant="outline" className="justify-start" asChild>
              <Link to="/import">
                <Upload />
                Import a test
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div className="space-y-1">
            <CardTitle className="text-base">Recent attempts</CardTitle>
            <CardDescription>Submitted attempts, newest first.</CardDescription>
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/history">
              View all
              <ArrowRight />
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          {data.recentAttempts.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Test</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead>Accuracy</TableHead>
                  <TableHead className="text-right">Result</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.recentAttempts.map((attempt) => (
                  <TableRow key={attempt.attemptId}>
                    <TableCell>
                      <p className="font-medium">{attempt.testTitle}</p>
                      <p className="text-xs text-muted-foreground">
                        {attempt.subject} Â· v{attempt.testVersion}
                      </p>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {attempt.submittedAt ? formatDateTime(attempt.submittedAt) : 'â€”'}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {formatPercent(attempt.percentage ?? 0)}
                      </Badge>
                    </TableCell>
                    <TableCell>{formatPercent(attempt.accuracy ?? 0)}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" asChild>
                        <Link to={`/results/${attempt.attemptId}`}>Review</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState
              icon={FileText}
              title="Nothing submitted yet"
              description="Import a test file to get started, then attempt it. Every result you see here will come from stored data."
              action={
                <Button asChild>
                  <Link to="/import">
                    <Upload />
                    Import a test
                  </Link>
                </Button>
              }
              className="border-0 bg-transparent"
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}

