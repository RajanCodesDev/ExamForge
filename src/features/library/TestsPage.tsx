import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpenCheck,
  Clock,
  FileText,
  Globe,
  Library,
  PlayCircle,
  Search,
  Timer,
  Trophy,
  Upload,
  UserRound,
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
import type { TestSummary } from '@/domain/entities';
import { difficultyLevels } from '@/domain/test/schema';
import { formatDuration, formatPercent, titleCase } from '@/lib/format';
import type { SharedTestSummary } from '@/services/cloudSyncService';
import { useCurrentUser } from '@/stores/auth';

function TestGrid({
  tests,
  resumeByTest,
  startingId,
  onStart,
}: {
  tests: TestSummary[];
  resumeByTest: Map<string, string>;
  startingId: string | null;
  onStart: (testId: string) => void;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {tests.map((test) => {
        const resumeId = resumeByTest.get(test.id);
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
                {test.importedByCurrentUser ? <Badge variant="outline">Imported by you</Badge> : null}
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
                    <Button size="sm" onClick={() => void onStart(test.id)} disabled={startingId === test.id}>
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
  );
}

export function TestsPage() {
  const user = useCurrentUser();
  const { testLibrary, exam, cloudSync } = useServices();
  const navigate = useNavigate();
  const { state, reload } = useAsync(
    async () => {
      const [tests, resumable] = await Promise.all([
        testLibrary.list(user.id, { includeArchived: true }),
        exam.resumable(user.id),
      ]);
      const active = tests;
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
  const [globalUsername, setGlobalUsername] = useState('');
  const [globalOwner, setGlobalOwner] = useState<string | null>(null);
  const [globalResults, setGlobalResults] = useState<SharedTestSummary[]>([]);
  const [globalBusy, setGlobalBusy] = useState(false);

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

  const yourTests = useMemo(() => filtered.filter((test) => test.importedByCurrentUser), [filtered]);
  const globalLibrary = useMemo(() => filtered, [filtered]);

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

  async function searchGlobalTests() {
    const name = globalUsername.trim();
    if (!name) return;
    setGlobalBusy(true);
    try {
      const result = await cloudSync.searchTestsByUsername(name);
      if (!result) {
        setGlobalOwner(null);
        setGlobalResults([]);
        toast.info(`No profile found for “${name}”.`);
        return;
      }
      setGlobalOwner(result.ownerUsername);
      setGlobalResults(result.tests);
      if (result.tests.length === 0) {
        toast.info(`${result.ownerUsername} has not added any tests yet.`);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setGlobalBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Test library"
        description="Every available test version, with your personal attempt count and best score."
        actions={
          <Button asChild>
            <Link to="/import">
              <Upload />
              Import test
            </Link>
          </Button>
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
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={showArchived}
                  onChange={(event) => setShowArchived(event.target.checked)}
                />
                Archived
              </label>
            </CardContent>
          </Card>

          {filtered.length > 0 ? (
            <div className="space-y-8">
              <section className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                      <UserRound className="size-4 text-primary" />
                      Your Tests
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Tests you imported into your library.
                    </p>
                  </div>
                  <Badge variant="secondary">{yourTests.length}</Badge>
                </div>
                {yourTests.length > 0 ? (
                  <TestGrid
                    tests={yourTests}
                    resumeByTest={data.resumeByTest}
                    startingId={startingId}
                    onStart={start}
                  />
                ) : (
                  <div className="rounded-xl border border-dashed bg-card/40 px-4 py-6 text-sm text-muted-foreground">
                    {data.tests.some((test) => test.importedByCurrentUser)
                      ? 'No tests you imported match these filters.'
                      : 'You have not imported any tests yet. Tests you import will appear here.'}
                  </div>
                )}
              </section>

              <section className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                      <Library className="size-4 text-primary" />
                      Global Library
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      All tests in the library, including tests imported by other profiles.
                    </p>
                  </div>
                  <Badge variant="secondary">{globalLibrary.length}</Badge>
                </div>
                <TestGrid
                  tests={globalLibrary}
                  resumeByTest={data.resumeByTest}
                  startingId={startingId}
                  onStart={start}
                />
              </section>
            </div>
          ) : (
            <EmptyState
              icon={BookOpenCheck}
              title={data.tests.length === 0 ? 'No tests have been imported yet' : 'No tests match these filters'}
              description={
                  data.tests.length === 0
                    ? 'Import a versioned JSON test file or search a username to add tests to the library.'
                    : 'Adjust the search term, subject, difficulty, or archived filter.'
              }
              action={
                data.tests.length === 0 ? (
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
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Globe className="size-4" />
            Find a user&apos;s tests
          </CardTitle>
          <CardDescription>
            Search a username to browse the tests in that profile&apos;s library. Open a test to
            import it into your own library.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void searchGlobalTests();
            }}
          >
            <Input
              value={globalUsername}
              onChange={(event) => setGlobalUsername(event.target.value)}
              placeholder="Username"
              className="max-w-xs"
              aria-label="Username to search"
            />
            <Button
              type="submit"
              variant="outline"
              disabled={globalBusy || !globalUsername.trim()}
            >
              {globalBusy ? <Spinner /> : <Search />}
              Search
            </Button>
          </form>
          {globalResults.length > 0 ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <UserRound className="size-4" />
                Tests by <span className="font-medium text-foreground">{globalOwner}</span>
                <Badge variant="secondary">{globalResults.length}</Badge>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {globalResults.map((shared) => (
                  <Card key={`${shared.ownerUsername}:${shared.id}`} className="flex flex-col">
                    <CardHeader className="flex-1">
                      <CardTitle className="text-base leading-snug">{shared.title}</CardTitle>
                      <CardDescription className="line-clamp-2">
                        {shared.description || 'No description provided.'}
                      </CardDescription>
                      <div className="flex flex-wrap gap-1.5 pt-2">
                        <Badge variant="secondary">{shared.subject}</Badge>
                        <Badge variant="outline">{shared.category}</Badge>
                        <Badge variant="outline">{titleCase(shared.difficulty)}</Badge>
                        <Badge variant="outline">v{shared.version}</Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <dl className="grid grid-cols-3 gap-2 text-sm">
                        <div>
                          <dt className="text-xs text-muted-foreground">Questions</dt>
                          <dd className="font-medium">{shared.questionCount}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Marks</dt>
                          <dd className="font-medium">{shared.totalMarks}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Duration</dt>
                          <dd className="font-medium">{formatDuration(shared.durationSeconds)}</dd>
                        </div>
                      </dl>
                      <Button size="sm" asChild>
                        <Link
                          to={`/users/${encodeURIComponent(shared.ownerUsername)}/tests/${encodeURIComponent(shared.id)}`}
                        >
                          View test
                        </Link>
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
