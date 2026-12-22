import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Clock,
  Download,
  FileText,
  History,
  PlayCircle,
  type LucideIcon,
  Timer,
  Trash2,
  Trophy,
} from 'lucide-react';
import { toast } from 'sonner';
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
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorPanel, PageHeader } from '@/components/ui/feedback';
import { PageLoading, Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { errorMessage } from '@/domain/errors';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime, formatDuration, formatPercent, titleCase } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';

export function TestDetailPage() {
  const { testId } = useParams<{ testId: string }>();
  const user = useCurrentUser();
  const { testLibrary, exam, cloudSync, driver } = useServices();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const { state, reload } = useAsync(async () => {
    if (!testId) throw new Error('A test id is required');
    const [detail, resumable, history] = await Promise.all([
      testLibrary.detail(user.id, testId),
      exam.resumable(user.id),
      exam.history(user.id),
    ]);
    return {
      detail,
      resumedAttempt: resumable.find((item) => item.test.id === testId)?.attempt ?? null,
      attempts: history.filter((item) => item.testId === testId),
    };
  }, [testId, user.id]);

  async function handleStart() {
    if (!testId) return;
    setBusy(true);
    try {
      const result = await exam.startOrResume(user.id, testId);
      navigate(`/exam/${result.attemptId}`);
    } catch (error) {
      toast.error(errorMessage(error));
      setBusy(false);
    }
  }

  async function toggleArchive(archived: boolean) {
    if (!testId) return;
    try {
      await testLibrary.setArchived(user.id, testId, archived);
      toast.success(archived ? 'Test archived' : 'Test restored');
      reload();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function handleDeleteTest() {
    if (!testId) return;
    setDeleting(true);
    try {
      await testLibrary.deleteTest(user.id, testId);
      void cloudSync.pushProfileSnapshot(user.username, driver).catch(() => undefined);
      toast.success('Test deleted from your library.');
      navigate('/tests');
    } catch (error) {
      toast.error(errorMessage(error));
      setDeleting(false);
    }
  }

  async function handleExport() {
    if (!testId) return;
    try {
      const exported = await testLibrary.exportDefinition(user.id, testId);
      const blob = new Blob([exported.json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = exported.fileName;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported version ${exported.version}`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  if (state.status === 'loading') {
    return <PageLoading label="Loading test details…" />;
  }
  if (state.status === 'error') {
    return <ErrorPanel message={state.message} onRetry={reload} />;
  }

  const { detail, resumedAttempt, attempts } = state.data;
  if (!detail) {
    return (
      <div className="space-y-6">
        <PageHeader title="Test not found" />
        <EmptyState
          icon={FileText}
          title="This test does not exist on this device"
          description="It may have been removed by a future version of the app, or the link is out of date."
          action={
            <Button asChild>
              <Link to="/tests">Back to the library</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const latest = detail.versions[0];

  return (
    <div className="space-y-6">
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
          <Link to="/tests">
            <ArrowLeft />
            Test library
          </Link>
        </Button>
        <PageHeader
          title={detail.title}
          description={detail.description || 'No description was provided for this test.'}
          actions={
            <>
              <Button variant="outline" onClick={() => void handleExport()}>
                <Download />
                Export JSON
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline">
                    {detail.archivedAt ? <ArchiveRestore /> : <Archive />}
                    {detail.archivedAt ? 'Restore' : 'Archive'}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      {detail.archivedAt ? 'Restore this test?' : 'Archive this test?'}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      {detail.archivedAt
                        ? 'The test will become available for new attempts again. Existing attempts and results are unchanged.'
                        : 'This test will be hidden from the active library until restored. Existing attempts, results, and version history are preserved and remain readable.'}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={() => void toggleArchive(!detail.archivedAt)}>
                      {detail.archivedAt ? 'Restore test' : 'Archive test'}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              {detail.importedByCurrentUser ? (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" className="text-destructive hover:text-destructive" disabled={deleting}>
                      {deleting ? <Spinner /> : <Trash2 />}
                      Delete test
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete this test?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This removes “{detail.title}” from your library and from your shared profile.
                        Profiles that already imported it keep their copy, and your past attempts and
                        results stay available.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={() => void handleDeleteTest()}>
                        Delete test
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              ) : null}
              {resumedAttempt ? (
                <Button asChild>
                  <Link to={`/exam/${resumedAttempt.id}`}>
                    <PlayCircle />
                    Resume attempt
                  </Link>
                </Button>
              ) : (
                <Button onClick={() => void handleStart()} disabled={busy || Boolean(detail.archivedAt)}>
                  {busy ? <Spinner /> : <Timer />}
                  {detail.archivedAt ? 'Archived' : 'Start test'}
                </Button>
              )}
            </>
          }
        />

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{detail.subject}</Badge>
          <Badge variant="outline">{detail.category}</Badge>
          <Badge variant="outline">{titleCase(detail.difficulty)}</Badge>
          <Badge variant="outline">Version {detail.latestVersion}</Badge>
          {detail.archivedAt ? <Badge variant="destructive">Archived</Badge> : null}
          {detail.tags.map((tag) => (
            <Badge key={tag} variant="outline">
              {tag}
            </Badge>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Questions" value={String(detail.totalQuestions)} icon={FileText} />
        <Metric label="Total marks" value={String(detail.totalMarks)} icon={Trophy} />
        <Metric label="Duration" value={formatDuration(detail.durationSeconds)} icon={Clock} />
        <Metric
          label="Your best"
          value={detail.bestScore === null ? '—' : formatPercent(detail.bestScore)}
          icon={Trophy}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Sections</CardTitle>
            <CardDescription>
              Question composition from the version that new attempts will use.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {latest?.definition.sections.map((section, index) => (
              <div key={section.id} className="rounded-lg border p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="flex size-7 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                      {index + 1}
                    </span>
                    <p className="font-medium">{section.title}</p>
                  </div>
                  <Badge variant="outline">{section.questions.length} questions</Badge>
                </div>
                {section.description ? (
                  <p className="mt-2 text-sm text-muted-foreground">{section.description}</p>
                ) : null}
                <p className="mt-2 text-xs text-muted-foreground">
                  {section.questions.reduce((sum, question) => sum + question.marks, 0)} marks
                </p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Version history</CardTitle>
            <CardDescription>Imported versions are immutable.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {detail.versions.map((version) => (
              <div key={version.id} className="rounded-lg border p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-medium">Version {version.version}</span>
                  <Badge variant={version.version === detail.latestVersion ? 'default' : 'outline'}>
                    {version.version === detail.latestVersion ? 'Latest' : 'Historical'}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatDateTime(version.createdAt)} · {version.questionCount} questions ·{' '}
                  {version.totalMarks} marks
                </p>
                <p className="mt-1 break-all text-[11px] text-muted-foreground">
                  Hash {version.contentHash.slice(0, 16)}…
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="size-4" />
            Your attempts
          </CardTitle>
          <CardDescription>Results are tied to the version you attempted.</CardDescription>
        </CardHeader>
        <CardContent>
          {attempts.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Started</TableHead>
                  <TableHead>Version</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {attempts.map((attempt) => (
                  <TableRow key={attempt.attemptId}>
                    <TableCell>{formatDateTime(attempt.startedAt)}</TableCell>
                    <TableCell>v{attempt.testVersion}</TableCell>
                    <TableCell>
                      <Badge variant={attempt.status === 'submitted' ? 'success' : 'warning'}>
                        {attempt.status === 'submitted' ? 'Submitted' : 'In progress'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {attempt.percentage === null ? '—' : formatPercent(attempt.percentage)}
                    </TableCell>
                    <TableCell>
                      {attempt.timeTakenSeconds === null
                        ? '—'
                        : formatDuration(attempt.timeTakenSeconds)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" asChild>
                        <Link
                          to={
                            attempt.status === 'submitted'
                              ? `/results/${attempt.attemptId}`
                              : `/exam/${attempt.attemptId}`
                          }
                        >
                          {attempt.status === 'submitted' ? 'Review' : 'Resume'}
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="py-6 text-sm text-muted-foreground">
              You have not attempted this test yet. Starting it creates an immutable snapshot of
              this version for your attempt.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Metric({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <span className="rounded-lg bg-primary/10 p-2 text-primary">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="font-semibold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}
