import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Medal, Trophy, Users } from 'lucide-react';
import { useServices } from '@/app/ServicesProvider';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorPanel, PageHeader } from '@/components/ui/feedback';
import { Input, Label, Select } from '@/components/ui/input';
import { PageLoading } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime, formatDuration, formatPercent } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';
import type { LeaderboardMetric } from '@/services/leaderboardService';

export function LeaderboardPage() {
  const user = useCurrentUser();
  const { leaderboard, testLibrary } = useServices();
  const [metric, setMetric] = useState<LeaderboardMetric>('percentage');
  const [testId, setTestId] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { state, reload } = useAsync(async () => {
    const [tests, entries] = await Promise.all([
      testLibrary.list(user.id),
      leaderboard.ranking(
        user.id,
        {
          testId: testId === 'all' ? undefined : testId,
          from: from ? `${from}T00:00:00.000Z` : undefined,
          to: to ? `${to}T23:59:59.999Z` : undefined,
        },
        metric,
      ),
    ]);
    return { tests, entries };
  }, [user.id, metric, testId, from, to]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leaderboard"
        description="Rankings between local accounts on this device. This is not a national or global leaderboard."
      />

      <div className="flex items-start gap-3 rounded-lg border border-primary/20 bg-primary/5 p-4 text-sm">
        <Users className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <p className="text-muted-foreground">
          <span className="font-medium text-foreground">Local device only.</span> Rankings are
          computed from attempt results stored in this device's SQLite database. No data is
          synchronised to a server, and users on other devices are not included.
        </p>
      </div>

      <Card>
        <CardContent className="grid gap-3 p-4 md:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="leaderboard-metric" className="text-xs text-muted-foreground">
              Rank by
            </Label>
            <Select
              id="leaderboard-metric"
              value={metric}
              onChange={(event) => setMetric(event.target.value as LeaderboardMetric)}
            >
              <option value="percentage">Best percentage</option>
              <option value="score">Best raw score</option>
              <option value="accuracy">Best accuracy</option>
              <option value="time">Fastest completion</option>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="leaderboard-test" className="text-xs text-muted-foreground">
              Test
            </Label>
            <Select
              id="leaderboard-test"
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
            <Label htmlFor="leaderboard-from" className="text-xs text-muted-foreground">
              From
            </Label>
            <Input
              id="leaderboard-from"
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => setFrom(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="leaderboard-to" className="text-xs text-muted-foreground">
              To
            </Label>
            <Input
              id="leaderboard-to"
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => setTo(event.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      {state.status === 'loading' ? <PageLoading label="Calculating local rankings…" /> : null}
      {state.status === 'error' ? <ErrorPanel message={state.message} onRetry={reload} /> : null}

      {state.status === 'success' ? (
        state.data.entries.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Trophy className="size-4" />
                Rankings
              </CardTitle>
              <CardDescription>
                One best result per local account for the selected metric and filters.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">Rank</TableHead>
                    <TableHead>Account</TableHead>
                    <TableHead>Best result</TableHead>
                    <TableHead>Score</TableHead>
                    <TableHead>Accuracy</TableHead>
                    <TableHead>Time</TableHead>
                    <TableHead>Test</TableHead>
                    <TableHead>Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {state.data.entries.map((entry) => (
                    <TableRow
                      key={entry.userId}
                      className={entry.isCurrentUser ? 'bg-primary/5' : undefined}
                    >
                      <TableCell>
                        <span className="flex items-center gap-1.5 font-semibold">
                          {entry.rank <= 3 ? (
                            <Medal
                              className={
                                entry.rank === 1
                                  ? 'size-4 text-amber-500'
                                  : entry.rank === 2
                                    ? 'size-4 text-slate-400'
                                    : 'size-4 text-orange-600'
                              }
                            />
                          ) : null}
                          {entry.rank}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="font-medium">{entry.username}</span>
                        {entry.isCurrentUser ? (
                          <Badge variant="outline" className="ml-2">
                            You
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell>{formatPercent(entry.percentage)}</TableCell>
                      <TableCell>
                        {entry.totalScore} / {entry.maxScore}
                      </TableCell>
                      <TableCell>{formatPercent(entry.accuracy)}</TableCell>
                      <TableCell>{formatDuration(entry.timeTakenSeconds)}</TableCell>
                      <TableCell>
                        <Link to={`/tests/${entry.testId}`} className="hover:underline">
                          {entry.testTitle}
                        </Link>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatDateTime(entry.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        ) : (
          <EmptyState
            icon={Trophy}
            title="No ranked results yet"
            description="Submit a completed attempt to appear on the local leaderboard. If filters are active, clear them to include all results."
          />
        )
      ) : null}
    </div>
  );
}
