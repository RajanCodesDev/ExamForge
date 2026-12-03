import { useDeferredValue, useState } from 'react';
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
import type { AttemptStatus } from '@/domain/entities';
import { ExportResultButton } from '@/features/results/ExportResultButton';

const PAGE_SIZE = 20;

type StatusFilter = AttemptStatus | 'all';

export function HistoryPage() {
  const user = useCurrentUser();
  const { exam } = useServices();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [page, setPage] = useState(0);

  const { state, reload } = useAsync(
    () =>
      exam.historyPage(user.id, {
        search: deferredSearch,
        status,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      }),
    [user.id, deferredSearch, status, page],
  );

  const hasFilters = deferredSearch.trim().length > 0 || status !== 'all';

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
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(0);
                  }}
                  placeholder="Search by test or subject"
                  className="pl-9"
                  aria-label="Search attempt history"
                />
              </div>
              <Select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as StatusFilter);
                  setPage(0);
                }}
                aria-label="Filter by attempt status"
              >
                <option value="all">All statuses</option>
                <option value="submitted">Submitted</option>
                <option value="in_progress">In progress</option>
                <option value="abandoned">Abandoned</option>
              </Select>
            </CardContent>
          </Card>

          {state.data.total === 0 ? (
            <EmptyState
              icon={History}
              title={hasFilters ? 'No attempts match these filters' : 'No attempts yet'}
              description={
                hasFilters
                  ? 'Change the search term or status filter to see other attempts.'
                  : 'Start a test from the library. This page will then show every attempt and its stored result.'
              }
              action={
                hasFilters ? null : (
                  <Button asChild>
                    <Link to="/tests">Browse tests</Link>
                  </Button>
                )
              }
            />
          ) : (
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
                    {state.data.items.map((item) => (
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
                          <Badge variant={statusVariant(item.status)}>
                            {statusLabel(item.status)}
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
                          {item.status === 'submitted' ? (
                            <div className="flex justify-end gap-1">
                              <ExportResultButton
                                attemptId={item.attemptId}
                                label="Export"
                                variant="ghost"
                                size="sm"
                              />
                              <Button variant="ghost" size="sm" asChild>
                                <Link to={`/results/${item.attemptId}`}>
                                  Review
                                  <ArrowRight />
                                </Link>
                              </Button>
                            </div>
                          ) : item.status === 'in_progress' ? (
                            <Button variant="ghost" size="sm" asChild>
                              <Link to={`/exam/${item.attemptId}`}>
                                <PlayCircle />
                                Resume
                              </Link>
                            </Button>
                          ) : (
                            <span className="text-sm text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <div className="flex flex-col gap-3 border-t p-4 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                  <p aria-live="polite">
                    Showing {state.data.offset + 1}–
                    {state.data.offset + state.data.items.length} of {state.data.total}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page === 0}
                      onClick={() => setPage((current) => Math.max(0, current - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={state.data.offset + state.data.items.length >= state.data.total}
                      onClick={() => setPage((current) => current + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </>
      ) : null}
    </div>
  );
}

function statusLabel(status: AttemptStatus): string {
  if (status === 'submitted') return 'Submitted';
  if (status === 'abandoned') return 'Abandoned';
  return 'In progress';
}

function statusVariant(status: AttemptStatus): 'success' | 'warning' | 'secondary' {
  if (status === 'submitted') return 'success';
  if (status === 'abandoned') return 'secondary';
  return 'warning';
}
