import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpenCheck,
  Clock,
  FileText,
  PlayCircle,
  Search,
  Timer,
  Trophy,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { useServices } from '@/app/ServicesProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorPanel, PageHeader } from '@/components/ui/feedback';
import { Checkbox, Input, Select } from '@/components/ui/input';
import { PageLoading, Spinner } from '@/components/ui/spinner';
import { useAsync } from '@/hooks/useAsync';
import { errorMessage } from '@/domain/errors';
import { difficultyLevels } from '@/domain/test/schema';
import { formatDuration, formatPercent, titleCase } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';

export function TestsPage() {
  const user = useCurrentUser();
  const { testLibrary, exam } = useServices();
  const navigate = useNavigate();
  const { state, reload } = useAsync(
    async () => {
      const [tests, resumable] = await Promise.all([
        testLibrary.list(user.id, { includeArchived: true }),
        exam.resumable(user.id),
      ]);
      const active = tests.filter((test) => !test.archivedAt || user.role === 'admin');
      const resumeByTest = new Map(resumable.map((item) => [item.test.id, item.attempt.id]));
      return { tests: active, resumeByTest };
    },
    [user.id, user.role],
  );

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [subject, setSubject] = useState('all');
  const [difficulty, setDifficulty] = useState('all');
  const [showArchived, setShowArchived] = useState(false);
  const [startingId, setStartingId] = useState<string | null>(null);

  const data = state.status === 'success' ? state.data : null;

  const categories = useMemo(
    () => [...new Set((data?.tests ?? []).map((test) => test.category))].sort(),
    [data],
  );
  const subjects = useMemo(
    () => [...new Set((data?.tests ?? []).map((test) => test.subject))].sort(),
    [data],
  );

  const filtered = useMemo(() => {
    if (!data) return [];
    const term = search.trim().toLowerCase();
    return data.tests.filter((test) => {
      if (!showArchived && test.archivedAt) return false;
      if (showArchived && !test.archivedAt) return false;
      if (category !== 'all' && test.category !== category) return false;
      if (subject !== 'all' && test.subject !== subject) return false;
      if (difficulty !== 'all' && test.difficulty !== difficulty) return false;
      if (!term) return true;
      return (
        test.title.toLowerCase().includes(term) ||
        test.description.toLowerCase().includes(term) ||
        test.category.toLowerCase().includes(term) ||
        test.tags.some((tag) => tag.toLowerCase().includes(term))
      );
    });
  }, [data, search, category, subject, difficulty, showArchived]);

  async function start(testId: string) {
    setStartingId(testId);
    try {
      const result = await exam.startOrResume(user.id, testId);
      navigate(`/exam/${result.attemptId}`);
    } catch (error) {
      toast.error(errorMessage(error));
      setStartingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Test library"
        description="Every available test version, with your personal attempt count and best score."
        actions={
          user.role === 'admin' ? (
            <Button asChild>
              <Link to="/import">
                <Upload />
                Import test
              </Link>
            </Button>
          ) : null
        }
      />

      {state.status === 'loading' ? <PageLoading label="Loading tests…" /> : null}
      {state.status === 'error' ? <ErrorPanel message={state.message} onRetry={reload} /> : null}

      {data ? (
        <>
          <Card>
            <CardContent className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-[1fr_150px_180px_170px_auto]">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search title, description, category, or tag"
                  className="pl-9"
                  aria-label="Search tests"
                />
              </div>
              <Select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                aria-label="Filter by category"
              >
                <option value="all">All categories</option>
                {categories.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
              <Select
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                aria-label="Filter by subject"
              >
                <option value="all">All subjects</option>
                {subjects.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
              <Select
                value={difficulty}
                onChange={(event) => setDifficulty(event.target.value)}
                aria-label="Filter by difficulty"
              >
                <option value="all">All difficulties</option>
                {difficultyLevels.map((level) => (
                  <option key={level} value={level}>
                    {titleCase(level)}
                  </option>
                ))}
              </Select>
              {user.role === 'admin' ? (
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={showArchived}
                    onChange={(event) => setShowArchived(event.target.checked)}
                  />
                  Archived
                </label>
              ) : (
                <span />
              )}
            </CardContent>
          </Card>

          {filtered.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map((test) => {
                const resumeId = data.resumeByTest.get(test.id);
                return (
                  <Card key={test.id} className="flex flex-col">
                    <CardHeader className="flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <CardTitle className="text-base leading-snug">
                            <Link to={`/tests/${test.id}`} className="hover:underline">
                              {test.title}
                            </Link>
                          </CardTitle>
                          <CardDescription className="line-clamp-2">
                            {test.description || 'No description provided.'}
                          </CardDescription>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <Badge variant={test.archivedAt ? 'destructive' : 'outline'}>
                            {test.archivedAt ? 'Archived' : `v${test.latestVersion}`}
                          </Badge>
                          {test.bestScore !== null ? (
                            <Badge variant="success">
                              <Trophy className="size-3" />
                              {formatPercent(test.bestScore)}
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-2">
                        <Badge variant="secondary">{test.subject}</Badge>
                        <Badge variant="outline">{test.category}</Badge>
                        <Badge variant="outline">{titleCase(test.difficulty)}</Badge>
                        {test.tags.slice(0, 2).map((tag) => (
                          <Badge key={tag} variant="outline">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <dl className="grid grid-cols-3 gap-2 text-sm">
                        <div>
                          <dt className="text-xs text-muted-foreground">Questions</dt>
                          <dd className="font-medium">{test.totalQuestions}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Marks</dt>
                          <dd className="font-medium">{test.totalMarks}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Duration</dt>
                          <dd className="font-medium">{formatDuration(test.durationSeconds)}</dd>
                        </div>
                      </dl>
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Clock className="size-3.5" />
                          {test.attemptCount} attempt{test.attemptCount === 1 ? '' : 's'}
                        </span>
                        <div className="flex gap-2">
                          <Button variant="ghost" size="sm" asChild>
                            <Link to={`/tests/${test.id}`}>Details</Link>
                          </Button>
                          {test.archivedAt ? (
                            <Button size="sm" disabled>
                              Archived
                            </Button>
                          ) : resumeId ? (
                            <Button size="sm" asChild>
                              <Link to={`/exam/${resumeId}`}>
                                <PlayCircle />
                                Resume
                              </Link>
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              onClick={() => void start(test.id)}
                              disabled={startingId === test.id}
                            >
                              {startingId === test.id ? <Spinner /> : <Timer />}
                              Start
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={BookOpenCheck}
              title={data.tests.length === 0 ? 'No tests have been imported yet' : 'No tests match these filters'}
              description={
                data.tests.length === 0
                  ? user.role === 'admin'
                    ? 'Import a versioned JSON test file to make it available on this device.'
                    : 'Your administrator has not imported any tests on this device yet.'
                  : 'Adjust the search term, subject, difficulty, or archived filter.'
              }
              action={
                user.role === 'admin' && data.tests.length === 0 ? (
                  <Button asChild>
                    <Link to="/import">
                      <FileText />
                      Import the first test
                    </Link>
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
