import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, History, PlayCircle, Search } from 'lucide-react';
import { useServices } from '@/app/ServicesProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, ErrorPanel, PageHeader } from '@/components/ui/feedback';
import { Input, Select } from '@/components/ui/input';
import { PageLoading } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime, formatDuration, formatPercent } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';

export function HistoryPage() {
  const user = useCurrentUser();
  const { exam } = useServices();
  const { state, reload } = useAsync(() => exam.history(user.id), [user.id]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');

  const filtered = useMemo(() => {
    if (state.status !== 'success') return [];
    const term = search.trim().toLowerCase();
    return state.data.filter((item) => {
      if (status !== 'all' && item.status !== status) return false;
      if (!term) return true;
      return (
        item.testTitle.toLowerCase().includes(term) ||
        item.subject.toLowerCase().includes(term)
      );
    });
  }, [state, search, status]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attempt history"
        description="Every attempt on this device account, including interrupted attempts and the exact test version used."
      />

      {state.status === 'loading' ? <PageLoading label="Loading attempt history…" /> : null}
      {state.status === 'error' ? <ErrorPanel message={state.message} onRetry={reload} /> : null}

      {state.status === 'success' ? (
        <>
          <Card>
            <CardContent className="grid gap-3 p-4 sm:grid-cols-[1fr_180px]">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by test or subject"
                  className="pl-9"
                  aria-label="Search attempt history"
                />
              </div>
              <Select
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                aria-label="Filter by attempt status"
              >
                <option value="all">All statuses</option>
                <option value="submitted">Submitted</option>
                <option value="in_progress">In progress</option>
              </Select>
            </CardContent>
          </Card>

          {filtered.length > 0 ? (
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Test</TableHead>
                      <TableHead>Started</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Score</TableHead>
                      <TableHead>Accuracy</TableHead>
                      <TableHead>Time</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((item) => (
                      <TableRow key={item.attemptId}>
                        <TableCell>
                          <Link
                            to={`/tests/${item.testId}`}
                            className="font-medium underline-offset-4 hover:underline"
                          >
                            {item.testTitle}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            {item.subject} · version {item.testVersion}
                          </p>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {formatDateTime(item.startedAt)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={item.status === 'submitted' ? 'success' : 'warning'}>
                            {item.status === 'submitted' ? 'Submitted' : 'In progress'}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {item.totalScore === null || item.maxScore === null
                            ? '—'
                            : `${item.totalScore} / ${item.maxScore}`}
                          {item.percentage !== null ? (
                            <p className="text-xs text-muted-foreground">
                              {formatPercent(item.percentage)}
                            </p>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          {item.accuracy === null ? '—' : formatPercent(item.accuracy)}
                        </TableCell>
                        <TableCell>
                          {item.timeTakenSeconds === null
                            ? '—'
                            : formatDuration(item.timeTakenSeconds)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" asChild>
                            <Link
                              to={
                                item.status === 'submitted'
                                  ? `/results/${item.attemptId}`
                                  : `/exam/${item.attemptId}`
                              }
                            >
                              {item.status === 'submitted' ? (
                                <>
                                  Review
                                  <ArrowRight />
                                </>
                              ) : (
                                <>
                                  <PlayCircle />
                                  Resume
                                </>
                              )}
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ) : (
            <EmptyState
              icon={History}
              title={state.data.length === 0 ? 'No attempts yet' : 'No attempts match these filters'}
              description={
                state.data.length === 0
                  ? 'Start a test from the library. This page will then show every attempt and its stored result.'
                  : 'Change the search term or status filter to see other attempts.'
              }
              action={
                state.data.length === 0 ? (
                  <Button asChild>
                    <Link to="/tests">Browse tests</Link>
                  </Button>
                ) : null
              }
            />
          )}
        </>
      ) : null}
    </div>
  );
}
