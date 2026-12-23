import {
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpenCheck,
  Check,
  Clock,
  Download,
  FileText,
  Globe,
  GraduationCap,
  MoreVertical,
  PlayCircle,
  Search,
  Timer,
  Trash2,
  Trophy,
  Upload,
  UserRound,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { useServices } from '@/app/ServicesProvider';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState, ErrorPanel, PageHeader } from '@/components/ui/feedback';
import { Checkbox, Input, Select } from '@/components/ui/input';
import { PageLoading, Spinner } from '@/components/ui/spinner';
import { useAsync } from '@/hooks/useAsync';
import { errorMessage } from '@/domain/errors';
import type { TestSummary } from '@/domain/entities';
import {
  difficultyLevels,
  examCategories,
  type ExamCategory,
} from '@/domain/test/schema';
import { formatDuration, formatPercent, titleCase } from '@/lib/format';
import { cn } from '@/lib/cn';
import type { SharedTestSummary } from '@/services/cloudSyncService';
import { useCurrentUser } from '@/stores/auth';

const LONG_PRESS_MS = 550;
const LONG_PRESS_CLICK_SUPPRESS_MS = 800;

function TestGrid({
  tests,
  resumeByTest,
  startingId,
  onStart,
  selectedIds,
  onSelectOnly,
  onToggleSelect,
  onAssignExam,
  onDeleteRequest,
}: {
  tests: TestSummary[];
  resumeByTest: Map<string, string>;
  startingId: string | null;
  onStart: (testId: string) => void;
  selectedIds: Set<string>;
  onSelectOnly: (testId: string) => void;
  onToggleSelect: (testId: string) => void;
  onAssignExam: (test: TestSummary, exam: ExamCategory | null) => void;
  onDeleteRequest: (test: TestSummary) => void;
}) {
  const selectionMode = selectedIds.size > 0;
  const pressTimer = useRef<number | null>(null);
  const pressOrigin = useRef<{ x: number; y: number } | null>(null);
  const longPressAt = useRef(0);

  function cancelLongPress() {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  }

  function beginLongPress(event: ReactPointerEvent<HTMLDivElement>, testId: string) {
    if (selectionMode) {
      // A new pointer sequence starts after the previous long-press release; do not
      // let stale click suppression swallow this tap on another card.
      longPressAt.current = 0;
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    cancelLongPress();
    longPressAt.current = 0;
    pressOrigin.current = { x: event.clientX, y: event.clientY };
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null;
      longPressAt.current = performance.now();
      onSelectOnly(testId);
    }, LONG_PRESS_MS);
  }

  function moveLongPress(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pressOrigin.current || pressTimer.current === null) return;
    const dx = event.clientX - pressOrigin.current.x;
    const dy = event.clientY - pressOrigin.current.y;
    if (dx * dx + dy * dy > 100) cancelLongPress();
  }

  function finishLongPress() {
    cancelLongPress();
    pressOrigin.current = null;
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {tests.map((test) => {
        const resumeId = resumeByTest.get(test.id);
        const selected = selectedIds.has(test.id);
        return (
          <Card
            key={test.id}
            data-testid="library-test-card"
            className={cn(
              'flex select-none flex-col',
              selectionMode && 'cursor-pointer',
              selected && 'border-primary ring-2 ring-primary/20',
            )}
            onPointerDown={(event) => beginLongPress(event, test.id)}
            onPointerMove={moveLongPress}
            onPointerUp={finishLongPress}
            onPointerCancel={finishLongPress}
            onPointerLeave={finishLongPress}
            onContextMenu={(event) => event.preventDefault()}
            onClickCapture={(event) => {
              if (longPressAt.current > 0) {
                const elapsed = performance.now() - longPressAt.current;
                longPressAt.current = 0;
                if (elapsed < LONG_PRESS_CLICK_SUPPRESS_MS) {
                  event.preventDefault();
                  event.stopPropagation();
                  return;
                }
              }
              if (selectionMode) {
                event.preventDefault();
                event.stopPropagation();
                onToggleSelect(test.id);
              }
            }}
          >
            <CardHeader className="flex-1">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <CardTitle className="text-base leading-snug">
                    {selectionMode ? (
                      test.title
                    ) : (
                      <Link to={`/tests/${test.id}`} className="hover:underline">
                        {test.title}
                      </Link>
                    )}
                  </CardTitle>
                  <CardDescription className="line-clamp-2">
                    {test.description || 'No description provided.'}
                  </CardDescription>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <div className="flex items-center gap-1">
                    <Badge variant={test.archivedAt ? 'destructive' : 'outline'}>
                      {test.archivedAt ? 'Archived' : `v${test.latestVersion}`}
                    </Badge>
                    {selectionMode ? (
                      <Checkbox
                        checked={selected}
                        readOnly
                        aria-label={`Select ${test.title}`}
                      />
                    ) : (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="-mr-2 size-8"
                            aria-label={`Actions for ${test.title}`}
                          >
                            <MoreVertical />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>Exam section</DropdownMenuLabel>
                          <DropdownMenuRadioGroup
                            value={test.exam ?? 'none'}
                            onValueChange={(value) =>
                              onAssignExam(
                                test,
                                value === 'none' ? null : (value as ExamCategory),
                              )
                            }
                          >
                            <DropdownMenuRadioItem value="none">No exam</DropdownMenuRadioItem>
                            {examCategories.map((examName) => (
                              <DropdownMenuRadioItem key={examName} value={examName}>
                                {examName}
                              </DropdownMenuRadioItem>
                            ))}
                          </DropdownMenuRadioGroup>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onSelect={() => onToggleSelect(test.id)}>
                            <Check />
                            Select
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => onDeleteRequest(test)}
                            className="text-destructive focus:text-destructive"
                          >
                            <Trash2 />
                            Delete test
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                  {test.bestScore !== null ? (
                    <Badge variant="success">
                      <Trophy className="size-3" />
                      {formatPercent(test.bestScore)}
                    </Badge>
                  ) : null}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-2">
                {test.exam ? (
                  <Badge>
                    <GraduationCap className="size-3" />
                    {test.exam}
                  </Badge>
                ) : null}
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
                {selectionMode ? (
                  <span className="text-xs font-medium text-muted-foreground">
                    {selected ? 'Selected' : 'Tap to select'}
                  </span>
                ) : (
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
                        onClick={() => void onStart(test.id)}
                        disabled={startingId === test.id}
                      >
                        {startingId === test.id ? <Spinner /> : <Timer />}
                        Start
                      </Button>
                    )}
                  </div>
                )}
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
      const [tests, resumable, catalogResult, examSections] = await Promise.all([
        testLibrary.list(user.id, { includeArchived: true }),
        exam.resumable(user.id),
        testLibrary
          .listExamLibrary()
          .then((entries) => ({ entries, error: null as string | null }))
          .catch((caught: unknown) => ({ entries: [], error: errorMessage(caught) })),
        testLibrary.examSections().catch(() => []),
      ]);
      const resumeByTest = new Map(resumable.map((item) => [item.test.id, item.attempt.id]));
      return {
        tests,
        resumeByTest,
        catalog: catalogResult.entries,
        catalogError: catalogResult.error,
        examSections,
      };
    },
    [user.id, user.role],
  );

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [subject, setSubject] = useState('all');
  const [difficulty, setDifficulty] = useState('all');
  const [selectedExam, setSelectedExam] = useState<'all' | ExamCategory>('all');
  const [catalogExam, setCatalogExam] = useState('all');
  const [showArchived, setShowArchived] = useState(false);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [lookupUsername, setLookupUsername] = useState('');
  const [lookupOwner, setLookupOwner] = useState<string | null>(null);
  const [lookupResults, setLookupResults] = useState<SharedTestSummary[]>([]);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [importingAll, setImportingAll] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<TestSummary | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const data = state.status === 'success' ? state.data : null;

  const ownTests = useMemo(
    () => (data?.tests ?? []).filter((test) => test.importedByCurrentUser),
    [data],
  );
  const mySourceIds = useMemo(
    () => new Set(ownTests.map((test) => test.sourceId)),
    [ownTests],
  );

  const categories = useMemo(
    () => [...new Set(ownTests.map((test) => test.category))].sort(),
    [ownTests],
  );
  const subjects = useMemo(
    () => [...new Set(ownTests.map((test) => test.subject))].sort(),
    [ownTests],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return ownTests.filter((test) => {
      if (!showArchived && test.archivedAt) return false;
      if (showArchived && !test.archivedAt) return false;
      if (selectedExam !== 'all' && test.exam !== selectedExam) return false;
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
  }, [ownTests, search, selectedExam, category, subject, difficulty, showArchived]);

  const filteredCatalog = useMemo(() => {
    const entries = data?.catalog ?? [];
    return catalogExam === 'all'
      ? entries
      : entries.filter((entry) => entry.examSectionId === catalogExam);
  }, [data, catalogExam]);

  const visibleIds = useMemo(() => filtered.map((test) => test.id), [filtered]);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

  function toggleSelect(testId: string) {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(testId)) next.delete(testId);
      else next.add(testId);
      return next;
    });
  }

  function toggleSelectAllVisible() {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (allVisibleSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  }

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

  async function assignExam(test: TestSummary, examName: ExamCategory | null) {
    try {
      await testLibrary.setExam(user.id, test.id, examName);
      toast.success(
        examName
          ? `Moved "${test.title}" to ${examName}.`
          : `Cleared the exam section for "${test.title}".`,
      );
      reload();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function handleDeleteTest() {
    if (!deleteTarget) return;
    setDeleting(true);
    const { id, title } = deleteTarget;
    try {
      await testLibrary.deleteTest(user.id, id);
      setSelectedIds((previous) => {
        const next = new Set(previous);
        next.delete(id);
        return next;
      });
      setDeleteTarget(null);
      toast.success(`Deleted "${title}" from your library.`);
      reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDeleting(false);
    }
  }

  async function handleBulkDelete() {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setDeleting(true);
    try {
      const deleted = await testLibrary.deleteTests(user.id, ids);
      setSelectedIds(new Set());
      setBulkDeleteOpen(false);
      toast.success(`Deleted ${deleted} test${deleted === 1 ? '' : 's'} from your library.`);
      reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDeleting(false);
    }
  }

  async function searchGlobalTests() {
    const name = lookupUsername.trim();
    if (!name) return;
    setLookupBusy(true);
    try {
      const result = await cloudSync.searchTestsByUsername(name);
      if (!result) {
        setLookupOwner(null);
        setLookupResults([]);
        toast.info(`No profile found for "${name}".`);
        return;
      }
      setLookupOwner(result.ownerUsername);
      setLookupResults(result.tests);
      if (result.tests.length === 0) {
        toast.info(`${result.ownerUsername} has not added any tests yet.`);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setLookupBusy(false);
    }
  }

  async function importAllFromUser() {
    if (!lookupOwner) return;
    setImportingAll(true);
    try {
      const shared = await cloudSync.getUserTests(lookupOwner);
      if (!shared) {
        toast.info(`No profile found for "${lookupOwner}".`);
        return;
      }
      if (shared.tests.length === 0 && shared.invalidCount === 0) {
        toast.info(`${shared.ownerUsername} has no tests available to import.`);
        return;
      }
      const result = await testLibrary.importMany(
        shared.tests.map((test) => ({ definition: test.definition, exam: test.exam })),
        user.id,
      );
      if (result.failed > 0) {
        toast.error(
          `${result.failed} test${result.failed === 1 ? '' : 's'} could not be imported: ${
            result.errors[0]?.message ?? 'unknown error'
          }`,
        );
      }
      if (result.imported === 0 && result.failed === 0) {
        toast.info(
          result.skipped > 0
            ? `All ${result.skipped} shared test${result.skipped === 1 ? '' : 's'} are already in your library.`
            : 'No tests were imported.',
        );
      } else if (result.imported > 0) {
        const conflictNote =
          result.renamed > 0
            ? ` (${result.renamed} saved with a unique ID to avoid conflicts)`
            : '';
        const skipNote =
          result.skipped > 0
            ? `; skipped ${result.skipped} already in your library`
            : '';
        toast.success(`Imported ${result.imported} test${result.imported === 1 ? '' : 's'}${conflictNote}${skipNote}.`);
      }
      if (shared.invalidCount > 0) {
        toast.warning(
          `${shared.invalidCount} shared test${shared.invalidCount === 1 ? '' : 's'} had invalid definitions and were skipped.`,
        );
      }
      reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setImportingAll(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Test library"
        description="Your imported tests, with exam filters, attempts, and best scores."
        actions={
          <Button asChild>
            <Link to="/import">
              <Upload />
              Import test
            </Link>
          </Button>
        }
      />

      {state.status === 'loading' ? <PageLoading label="Loading tests..." /> : null}
      {state.status === 'error' ? <ErrorPanel message={state.message} onRetry={reload} /> : null}

      {data ? (
        <>
          <Card>
            <CardContent className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-[1fr_150px_150px_170px_150px_auto]">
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
                value={selectedExam}
                onChange={(event) =>
                  setSelectedExam(event.target.value as 'all' | ExamCategory)
                }
                aria-label="Filter by exam"
              >
                <option value="all">All exams</option>
                {examCategories.map((examName) => (
                  <option key={examName} value={examName}>
                    {examName}
                  </option>
                ))}
              </Select>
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

          {selectedIds.size > 0 ? (
            <Card className="border-primary/30 bg-primary/5">
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Check className="size-4 text-primary" />
                  {selectedIds.size} selected
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={toggleSelectAllVisible}
                    disabled={visibleIds.length === 0}
                  >
                    {allVisibleSelected ? 'Clear visible' : 'Select all visible'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedIds(new Set())}
                    disabled={deleting}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setBulkDeleteOpen(true)}
                    disabled={deleting}
                  >
                    <Trash2 />
                    Delete selected
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {filtered.length > 0 ? (
            <section className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                    <UserRound className="size-4 text-primary" />
                    My Library
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Tests you imported into your library. Long-press a card to select multiple.
                  </p>
                </div>
                <Badge variant="secondary">{filtered.length}</Badge>
              </div>
              <TestGrid
                tests={filtered}
                resumeByTest={data.resumeByTest}
                startingId={startingId}
                onStart={start}
                selectedIds={selectedIds}
                onSelectOnly={(testId) => setSelectedIds(new Set([testId]))}
                onToggleSelect={toggleSelect}
                onAssignExam={(test, examName) => void assignExam(test, examName)}
                onDeleteRequest={(test) => setDeleteTarget(test)}
              />
            </section>
          ) : (
            <EmptyState
              icon={BookOpenCheck}
              title={
                ownTests.length === 0
                  ? 'No tests in your library yet'
                  : 'No tests match these filters'
              }
              description={
                ownTests.length === 0
                  ? 'Import a versioned JSON test file or search a username below to add tests to your library.'
                  : 'Adjust the exam section, search term, subject, difficulty, or archived filter.'
              }
              action={
                ownTests.length === 0 ? (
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

          <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                  <GraduationCap className="size-4 text-primary" />
                  Exam Library
                </h2>
                <p className="text-sm text-muted-foreground">
                  Curated tests published under an exam section. Start any test without importing it
                  into your personal library.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={catalogExam}
                  onChange={(event) => setCatalogExam(event.target.value)}
                  aria-label="Filter exam library by exam"
                >
                  <option value="all">All exams</option>
                  {data.examSections.map((section) => (
                    <option key={section.id} value={section.id}>
                      {section.title}
                    </option>
                  ))}
                </Select>
                <Badge variant="secondary">{filteredCatalog.length}</Badge>
              </div>
            </div>

            {data.catalogError && data.catalog.length === 0 ? (
              <ErrorPanel message={data.catalogError} onRetry={reload} />
            ) : filteredCatalog.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {filteredCatalog.map((entry) => {
                  const resumeId = data.resumeByTest.get(entry.testId);
                  const inLibrary = mySourceIds.has(entry.sourceId);
                  return (
                    <Card
                      key={entry.entryId}
                      data-testid="exam-library-card"
                      className="flex flex-col"
                    >
                      <CardHeader className="flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <CardTitle className="text-base leading-snug">{entry.title}</CardTitle>
                            <CardDescription className="line-clamp-2">
                              {entry.description || 'No description provided.'}
                            </CardDescription>
                          </div>
                          <Badge variant="outline">v{entry.version}</Badge>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-2">
                          <Badge>
                            <GraduationCap className="size-3" />
                            {entry.examSectionTitle}
                          </Badge>
                          <Badge variant="secondary">{entry.subject}</Badge>
                          <Badge variant="outline">{entry.category}</Badge>
                          <Badge variant="outline">{titleCase(entry.difficulty)}</Badge>
                          {inLibrary ? <Badge variant="success">In my library</Badge> : null}
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <dl className="grid grid-cols-3 gap-2 text-sm">
                          <div>
                            <dt className="text-xs text-muted-foreground">Questions</dt>
                            <dd className="font-medium">{entry.totalQuestions}</dd>
                          </div>
                          <div>
                            <dt className="text-xs text-muted-foreground">Marks</dt>
                            <dd className="font-medium">{entry.totalMarks}</dd>
                          </div>
                          <div>
                            <dt className="text-xs text-muted-foreground">Duration</dt>
                            <dd className="font-medium">
                              {formatDuration(entry.durationSeconds)}
                            </dd>
                          </div>
                        </dl>
                        <div className="flex justify-end gap-2">
                          {resumeId ? (
                            <Button size="sm" asChild>
                              <Link to={`/exam/${resumeId}`}>
                                <PlayCircle />
                                Resume
                              </Link>
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              onClick={() => void start(entry.testId)}
                              disabled={startingId === entry.testId}
                            >
                              {startingId === entry.testId ? <Spinner /> : <Timer />}
                              Start
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                icon={GraduationCap}
                title={
                  data.catalog.length === 0
                    ? 'No exam library tests yet'
                    : 'No exam library tests match this filter'
                }
                description={
                  data.catalog.length === 0
                    ? 'Published exam-section tests will appear here. You can still import tests into your personal library above.'
                    : 'Choose another exam section to see more published tests.'
                }
              />
            )}
          </section>
        </>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Globe className="size-4" />
            Find a user&apos;s tests
          </CardTitle>
          <CardDescription>
            Search a username to browse that profile&apos;s library. Import one test or import
            all new tests at once; tests already in your library are skipped.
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
              value={lookupUsername}
              onChange={(event) => setLookupUsername(event.target.value)}
              placeholder="Username"
              className="max-w-xs"
              aria-label="Username to search"
            />
            <Button
              type="submit"
              variant="outline"
              disabled={lookupBusy || !lookupUsername.trim()}
            >
              {lookupBusy ? <Spinner /> : <Search />}
              Search
            </Button>
          </form>
          {lookupResults.length > 0 ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                <div className="flex flex-wrap items-center gap-2">
                  <UserRound className="size-4" />
                  Tests by <span className="font-medium text-foreground">{lookupOwner}</span>
                  <Badge variant="secondary">{lookupResults.length}</Badge>
                </div>
                <Button
                  size="sm"
                  onClick={() => void importAllFromUser()}
                  disabled={importingAll}
                >
                  {importingAll ? <Spinner /> : <Download />}
                  Import all tests
                </Button>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {lookupResults.map((shared) => (
                  <Card key={`${shared.ownerUsername}:${shared.id}`} className="flex flex-col">
                    <CardHeader className="flex-1">
                      <CardTitle className="text-base leading-snug">{shared.title}</CardTitle>
                      <CardDescription className="line-clamp-2">
                        {shared.description || 'No description provided.'}
                      </CardDescription>
                      <div className="flex flex-wrap gap-1.5 pt-2">
                        {shared.exam ? (
                          <Badge>
                            <GraduationCap className="size-3" />
                            {shared.exam}
                          </Badge>
                        ) : null}
                        <Badge variant="secondary">{shared.subject}</Badge>
                        <Badge variant="outline">{shared.category}</Badge>
                        <Badge variant="outline">{titleCase(shared.difficulty)}</Badge>
                        <Badge variant="outline">v{shared.version}</Badge>
                        {mySourceIds.has(shared.id) ? (
                          <Badge variant="success">Already in library</Badge>
                        ) : null}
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

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this test?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes &quot;{deleteTarget?.title}&quot; from your library and your shared
              profile. Other profiles keep their own copy, and your past attempts and results
              stay available.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void handleDeleteTest();
              }}
              disabled={deleting}
            >
              {deleting ? <Spinner /> : null}
              Delete test
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={bulkDeleteOpen}
        onOpenChange={(open) => {
          if (!deleting) setBulkDeleteOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {selectedIds.size} selected test{selectedIds.size === 1 ? '' : 's'}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The selected tests are removed from your library and shared profile. Other
              profiles keep their own copies, and your past attempts and results remain
              available.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void handleBulkDelete();
              }}
              disabled={deleting}
            >
              {deleting ? <Spinner /> : <Trash2 />}
              Delete selected
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
