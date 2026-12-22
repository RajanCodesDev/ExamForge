import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  Download,
  FileText,
  Layers,
  Trophy,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { useServices } from '@/app/ServicesProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorPanel, PageHeader } from '@/components/ui/feedback';
import { PageLoading, Spinner } from '@/components/ui/spinner';
import { AppError, errorMessage } from '@/domain/errors';
import { useAsync } from '@/hooks/useAsync';
import { formatDuration, titleCase } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';

export function SharedTestPage() {
  const { username = '', testId = '' } = useParams<{ username: string; testId: string }>();
  const user = useCurrentUser();
  const { testLibrary, cloudSync, driver } = useServices();
  const navigate = useNavigate();
  const [importing, setImporting] = useState(false);

  const { state, reload } = useAsync(async () => {
    const shared = await cloudSync.getUserTest(username, testId);
    return { shared };
  }, [username, testId]);

  const shared = state.status === 'success' ? state.data.shared : null;

  async function handleImport() {
    if (!shared) return;
    setImporting(true);
    try {
      const result = await testLibrary.importMany(
        [{ definition: shared.definition, exam: shared.exam }],
        user.id,
      );
      const testId = result.importedTestIds[0] ?? result.skippedTestIds[0];
      if (!testId) {
        throw new AppError(
          result.errors[0]?.message ?? 'The shared test could not be imported',
          'import_validation',
        );
      }
      void cloudSync.pushProfileSnapshot(user.username, driver).catch(() => undefined);
      toast.success(
        result.skipped > 0
          ? `"${shared.title}" is ready in your library.`
          : `Imported "${shared.title}" into your library.`,
      );
      navigate(`/tests/${testId}`);
    } catch (error) {
      toast.error(errorMessage(error));
      setImporting(false);
    }
  }

  if (state.status === 'loading') {
    return <PageLoading label="Loading shared test…" />;
  }
  if (state.status === 'error') {
    return <ErrorPanel message={state.message} onRetry={reload} />;
  }
  if (!shared) {
    return (
      <div className="space-y-6">
        <PageHeader title="Shared test not found" />
        <EmptyState
          icon={UserRound}
          title="This test is not available"
          description="The profile may have removed the test, or its cloud copy has not been uploaded yet."
          action={
            <Button asChild>
              <Link to="/tests">Back to the library</Link>
            </Button>
          }
        />
      </div>
    );
  }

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
          title={shared.title}
          description={shared.description || 'No description was provided for this test.'}
          actions={
            <Button onClick={() => void handleImport()} disabled={importing}>
              {importing ? <Spinner /> : <Download />}
              Import to my library
            </Button>
          }
        />

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Badge variant="secondary">
            <UserRound className="size-3" />
            Shared by {shared.ownerUsername}
          </Badge>
          <Badge variant="secondary">{shared.subject}</Badge>
          <Badge variant="outline">{shared.category}</Badge>
          {shared.exam ? <Badge>{shared.exam}</Badge> : null}
          <Badge variant="outline">{titleCase(shared.difficulty)}</Badge>
          <Badge variant="outline">Version {shared.version}</Badge>
          {shared.tags.map((tag) => (
            <Badge key={tag} variant="outline">
              {tag}
            </Badge>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Questions" value={String(shared.questionCount)} icon={FileText} />
        <Metric label="Total marks" value={String(shared.totalMarks)} icon={Trophy} />
        <Metric label="Duration" value={formatDuration(shared.durationSeconds)} icon={Clock} />
        <Metric label="Pass marks" value={String(shared.definition.passingMarks)} icon={Layers} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Sections</CardTitle>
          <CardDescription>
            Question composition of this shared version. Import it to start attempts in your own
            library.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {shared.definition.sections.map((section, index) => (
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
                {section.questions.reduce((sum: number, question: { marks: number }) => sum + question.marks, 0)} marks
              </p>
            </div>
          ))}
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
