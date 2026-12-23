import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  FileJson,
  FileText,
  History,
  Upload,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { useServices } from '@/app/ServicesProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, PageHeader, StatCard } from '@/components/ui/feedback';
import { Textarea } from '@/components/ui/input';
import { PageLoading, Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { ImportValidationResult } from '@/domain/entities';
import { errorMessage } from '@/domain/errors';
import { testSamples, type TestSample } from '@/domain/test/samples';
import type { ImportServiceResult } from '@/services/testService';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';

export function ImportPage() {
  const user = useCurrentUser();
  const { testLibrary } = useServices();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [inspection, setInspection] = useState<ImportValidationResult | null>(null);
  const [result, setResult] = useState<ImportServiceResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const imports = useAsync(() => testLibrary.imports(user.id, 50), [user.id]);

  async function inspect(value: string) {
    setBusy(true);
    setResult(null);
    try {
      setInspection(await testLibrary.inspect(value, user.id));
    } catch (error) {
      toast.error(errorMessage(error));
      setInspection(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.json')) {
      toast.error('Choose a .json test file');
      return;
    }
    try {
      const content = await file.text();
      setFileName(file.name);
      setText(content);
      await inspect(content);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function handleImport() {
    if (!text.trim()) {
      toast.error('Paste or select a test file first');
      return;
    }
    setImporting(true);
    try {
      const imported = await testLibrary.import(text, user.id);
      setResult(imported);
      setInspection((current) =>
        current ? { ...current, existingImport: undefined } : current,
      );
      imports.reload();
      toast.success(
        imported.status === 'noop'
          ? 'That version is already imported — no duplicate rows were written'
          : 'Test imported successfully',
      );
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setImporting(false);
    }
  }

  function loadSample(sample: TestSample) {
    // Samples are local data, not downloads: they populate the editor in place and clear
    // any validation belonging to the previous text before validating the new content.
    setText(sample.json);
    setFileName(`${sample.key}.json`);
    setInspection(null);
    setResult(null);
    toast.success(`${sample.name} sample loaded into the editor`);
    void inspect(sample.json);
  }

  const preview = inspection?.ok ? inspection.preview : undefined;
  const alreadyImported =
    inspection?.existingImport?.identical === true &&
    inspection.existingImport.importedByCurrentUser;
  const canImport = Boolean(preview) && inspection?.ok === true && !alreadyImported;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Import a test"
        description="Select or paste a versioned JSON test. Validation runs before anything touches the database, and the write is atomic."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" asChild>
              <Link to="/help#json-format">Get JSON format</Link>
            </Button>
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Load a sample into the editor</CardTitle>
          <CardDescription>
            Samples are stored inside the app, so they work offline and never open a download
            or navigate away. Loading one replaces the editor text and resets old validation.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {testSamples.map((sample) => (
            <div key={sample.key} className="flex flex-col gap-2 rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">{sample.name}</p>
                <p className="text-xs text-muted-foreground">{sample.description}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-auto self-start"
                onClick={() => loadSample(sample)}
              >
                <FileJson />
                Load {sample.name}
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileJson className="size-4" />
              Test file
            </CardTitle>
            <CardDescription>
              Files use schemaVersion 1.0. Existing versions are immutable; changed content needs
              a higher version number.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(event) => void handleFile(event.target.files?.[0])}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
                <Upload />
                Choose JSON file
              </Button>
              {fileName ? <span className="text-sm text-muted-foreground">{fileName}</span> : null}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="test-json" className="text-sm font-medium">
                Or paste JSON
              </label>
              <Textarea
                id="test-json"
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  setInspection(null);
                  setResult(null);
                }}
                className="min-h-72 font-mono text-xs"
                placeholder='{"schemaVersion":"1.0","id":"…","version":1,…}'
                spellCheck={false}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void inspect(text)}
                disabled={busy || text.trim().length === 0}
              >
                {busy ? <Spinner /> : <FileText />}
                Validate and preview
              </Button>
              <Button
                type="button"
                onClick={() => void handleImport()}
                disabled={!canImport || importing}
              >
                {importing ? <Spinner /> : <CheckCircle2 />}
                Import test
              </Button>
            </div>
            {!inspection ? (
              <p className="text-xs text-muted-foreground">
                Validation checks the JSON shape, every cross-reference, duplicate IDs, marks, and
                section totals before enabling import.
              </p>
            ) : null}
            {inspection && !inspection.ok ? (
              <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4">
                <p className="flex items-center gap-2 text-sm font-medium text-destructive">
                  <AlertTriangle className="size-4" />
                  Validation failed — {inspection.errors.length} issue
                  {inspection.errors.length === 1 ? '' : 's'}
                </p>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {inspection.errors.map((error, index) => (
                    <li key={`${error.path}-${index}`}>
                      <code className="rounded bg-background px-1 py-0.5 text-xs">{error.path}</code>{' '}
                      {error.message}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {inspection?.ok &&
            inspection.existingImport?.identical &&
            inspection.existingImport.importedByCurrentUser ? (
              <div className="rounded-lg border border-success/30 bg-success/10 p-4 text-sm">
                <p className="flex items-center gap-2 font-medium text-success">
                  <CheckCircle2 className="size-4" />
                  Already imported
                </p>
                <p className="mt-1 text-muted-foreground">
                  Version {inspection.existingImport.version} matches this content exactly
                  (hash equal). Importing again is a safe no-op.
                </p>
              </div>
            ) : null}
            {result ? (
              <div className="rounded-lg border border-success/30 bg-success/10 p-4 text-sm">
                <p className="font-medium text-success">
                  {result.status === 'noop' ? 'No changes were needed' : 'Import complete'}
                </p>
                <p className="mt-1 text-muted-foreground">
                  {result.status === 'noop'
                    ? 'This version was already stored with identical content.'
                    : `Version ${result.version} was written atomically.`}
                </p>
                <Button variant="outline" size="sm" className="mt-3" asChild>
                  <Link to={`/tests/${result.testId}`}>View imported test</Link>
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Preview</CardTitle>
            <CardDescription>
              Summary computed from the validated definition, before it is stored.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {preview ? (
              <>
                <div>
                  <p className="text-lg font-semibold">{preview.definition.title}</p>
                  <p className="text-sm text-muted-foreground">
                    {preview.definition.subject} · {preview.definition.category} · version{' '}
                    {preview.definition.version}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <StatCard label="Questions" value={preview.stats.totalQuestions} />
                  <StatCard label="Total marks" value={preview.stats.totalMarks} />
                  <StatCard label="Sections" value={preview.stats.sectionCount} />
                  <StatCard label="Duration" value={`${Math.round(preview.stats.durationSeconds / 60)} min`} />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {preview.stats.typeDistribution
                    .filter((type) => type.count > 0)
                    .map((type) => (
                      <Badge key={type.type} variant="secondary">
                        {type.type.replace(/_/g, ' ')}: {type.count}
                      </Badge>
                    ))}
                </div>
                <div className="space-y-2">
                  {preview.definition.sections.map((section) => (
                    <div key={section.id} className="rounded-md border p-3 text-sm">
                      <p className="font-medium">{section.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {section.questions.length} questions ·{' '}
                        {section.questions.reduce((sum, question) => sum + question.marks, 0)} marks
                      </p>
                    </div>
                  ))}
                </div>
                {preview.warnings.length > 0 ? (
                  <div className="rounded-lg border border-warning/40 bg-warning/10 p-3">
                    <p className="flex items-center gap-2 text-sm font-medium text-warning">
                      <AlertTriangle className="size-4" />
                      {preview.warnings.length} warning
                      {preview.warnings.length === 1 ? '' : 's'}
                    </p>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                      {preview.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <p className="break-all text-[11px] text-muted-foreground">
                  SHA-256 {preview.contentHash}
                </p>
              </>
            ) : (
              <EmptyState
                icon={FileJson}
                title="Nothing validated yet"
                description="Choose a JSON file or paste content, then validate it to see the computed summary and warnings."
                className="border-0 bg-transparent py-10"
              />
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="size-4" />
            Import history
          </CardTitle>
          <CardDescription>An append-only record of every version added to the library.</CardDescription>
        </CardHeader>
        <CardContent>
          {imports.state.status === 'loading' ? <PageLoading label="Loading import history…" /> : null}
          {imports.state.status === 'error' ? (
            <p className="text-sm text-destructive">{imports.state.message}</p>
          ) : null}
          {imports.state.status === 'success' ? (
            imports.state.data.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Test</TableHead>
                    <TableHead>Version</TableHead>
                    <TableHead>Imported by</TableHead>
                    <TableHead>When</TableHead>
                    <TableHead>Warnings</TableHead>
                    <TableHead className="text-right">Open</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {imports.state.data.map((record) => (
                    <TableRow key={record.id}>
                      <TableCell className="font-medium">{record.testTitle}</TableCell>
                      <TableCell>v{record.version}</TableCell>
                      <TableCell>{record.importedByName}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatDateTime(record.createdAt)}
                      </TableCell>
                      <TableCell>
                        {record.warnings.length > 0 ? (
                          <Badge variant="warning">{record.warnings.length}</Badge>
                        ) : (
                          <Badge variant="success">None</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" asChild>
                          <Link to={`/tests/${record.testId}`}>Details</Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="py-4 text-sm text-muted-foreground">No imports recorded yet.</p>
            )
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
