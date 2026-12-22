import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  BookOpenCheck,
  CalendarDays,
  Check,
  ClipboardCopy,
  Database,
  Download,
  FileJson,
  FolderLock,
  HardDrive,
  KeyRound,
  ListChecks,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/feedback';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { exampleResultExportJson, importHelpExampleJson } from '@/domain/helpExamples';

const fieldReferenceRows: Array<[field: string, required: string, meaning: string]> = [
  ['schemaVersion', 'Yes', 'Must be "1.0".'],
  ['id', 'Yes', 'Stable test ID; reuse it for later versions.'],
  ['version', 'Yes', 'Integer starting at 1; increase for changed content.'],
  ['title, category, subject', 'Yes', 'Library labels.'],
  ['difficulty', 'Yes', '"easy", "medium", or "hard".'],
  ['durationSeconds', 'Yes', 'Exam time in seconds (10–86400).'],
  ['passingMarks', 'Yes', '0, or a mark total no greater than the paper.'],
  ['totalMarks', 'No', 'If supplied it must equal the computed total.'],
  ['negativeMarking', 'No', '{ enabled, marks }; defaults to disabled.'],
  ['shuffleQuestions / shuffleOptions', 'No', 'Per-attempt order randomisation.'],
  ['scoring', 'No', '{ mode: "all_or_nothing" | "partial", wrongOptionPenalty }.'],
  ['language', 'No', '"en", "hi", or "bilingual".'],
  ['tags, instructions', 'No', 'Library filters and student-facing instructions.'],
  ['sections', 'Yes', 'At least one section, each with at least one question.'],
];

const questionTypeRows: Array<[type: string, fields: string, answer: string]> = [
  ['single_choice', 'options, correctOptionId', '{ optionId }'],
  ['multiple_choice', 'options, correctOptionIds', '{ optionIds: [...] }'],
  ['true_false', 'correctAnswer', '{ value: true | false }'],
  ['assertion_reason', 'assertion, reason, options, correctOptionId', '{ optionId }'],
  ['match_the_following', 'leftItems, rightItems, correctPairs', '{ pairs: { leftId: rightId } }'],
  ['ordering', 'items, correctOrder', '{ order: [id, ...] }'],
];

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(`${label} copied`);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      toast.error('Your browser blocked clipboard access. Select the text and copy it manually.');
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => void copy()}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      title={copied ? `${label} copied` : `Copy ${label}`}
    >
      {copied ? <Check /> : <ClipboardCopy />}
      {copied ? 'Copied' : 'Copy'}
    </Button>
  );
}

function CodeBlock({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-0 max-w-full space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-sm font-medium break-words">{label}</p>
        <div className="shrink-0">
          <CopyButton value={value} label={label} />
        </div>
      </div>
      <pre className="max-h-72 w-full max-w-full overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 text-[11px] leading-5 text-slate-100 sm:max-h-96 sm:p-4 sm:text-xs">
        <code className="block min-w-0">{value}</code>
      </pre>
    </div>
  );
}

const anchorLinks = [
  ['profiles', 'Profiles'],
  ['daily-quiz', 'Daily Quiz'],
  ['import', 'Importing tests'],
  ['json-format', 'Test JSON format'],
  ['question-types', 'Question types'],
  ['marks-timing', 'Duration and marks'],
  ['result-export', 'Result export'],
  ['backup-restore', 'Backup and restore'],
  ['data-locations', 'Data locations'],
] as const;

export function HelpPage() {
  const location = useLocation();

  useEffect(() => {
    if (!location.hash) return;
    const id = location.hash.replace(/^#/, '');
    const target = document.getElementById(id);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [location.hash]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Help and formats"
        description="How profiles, Daily Quiz, import, scoring, result export, and backups work."
      />

      <div className="grid min-w-0 gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Help sections" className="lg:sticky lg:top-24 lg:self-start">
          <details className="rounded-xl border bg-card p-3 lg:hidden">
            <summary className="cursor-pointer list-none px-2 py-1 text-sm font-semibold text-foreground">
              On this page
              <span className="ml-2 text-xs font-normal text-muted-foreground">(tap to open)</span>
            </summary>
            <ul className="mt-2 space-y-1 text-sm">
              {anchorLinks.map(([id, label]) => (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    onClick={(event) => {
                      event.preventDefault();
                      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      event.currentTarget.closest('details')?.removeAttribute('open');
                    }}
                    className="block rounded-md px-2 py-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </details>
          <div className="hidden rounded-xl border bg-card p-3 lg:block">
            <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              On this page
            </p>
            <ul className="space-y-1 text-sm">
              {anchorLinks.map(([id, label]) => (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    onClick={(event) => {
                      event.preventDefault();
                      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="block rounded-md px-2 py-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>

        <div className="min-w-0 space-y-6">
          <section id="profiles" className="scroll-mt-28">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Users className="size-4" /> Profiles and switching
                </CardTitle>
                <CardDescription>
                  Profiles are separate identities backed by a SQLite database. Profile snapshots
                  sync to the embedded cloud database so the same profile can open on another
                  device and its tests can be found by username; there is no email verification.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-muted-foreground">
                <p>
                  Create a profile with a username and an optional 4â€“8 digit PIN. Your username is
                  used for cloud profile access and test discovery.
                  Without a PIN, selecting the profile switches instantly. With a PIN, the PIN is
                  required each time. Only a salted PBKDF2 hash is stored; the PIN itself is never
                  written to the database or a backup in readable form.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border p-3">
                    <p className="font-medium text-foreground">Each profile owns</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5">
                      <li>Attempts, in-progress deadlines, and history</li>
                      <li>Results, analytics, and leaderboard position</li>
                      <li>Optional PIN and profile card</li>
                    </ul>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="font-medium text-foreground">Shared across profiles</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5">
                      <li>The imported test library and version history</li>
                      <li>Import records and immutable test versions</li>
                      <li>Appearance and device-level preferences</li>
                    </ul>
                  </div>
                </div>
                <p>
                  Switching clears the previous profile&apos;s screen state and session before the
                  new profile loads. Existing attempts and results are never deleted. If you
                  forget a PIN, another profile on the same device still has its own data; the PIN
                  is not recoverable because it is stored only as a hash.
                </p>
              </CardContent>
            </Card>
          </section>

          <section id="daily-quiz" className="scroll-mt-28">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarDays className="size-4" /> Daily Quiz and target paper
                </CardTitle>
                <CardDescription>
                  One ASRB paper per day: 15 General Knowledge and 15 English questions, for 30
                  marks with +1 correct and −0.25 wrong.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-muted-foreground">
                <p>
                  After creating a profile or signing in for the first time, onboarding asks
                  whether you are preparing for <strong className="text-foreground">ASRB
                  Prelims</strong> or <strong className="text-foreground">ASRB Mains</strong>.
                  Change it whenever you like in <strong className="text-foreground">Settings
                  → Target paper</strong>.
                </p>
                <p>
                  The <strong className="text-foreground">Daily Quiz</strong> tab loads today&apos;s
                  published paper for your selected target paper. Each quiz has two sections,
                  General Knowledge and English, with 15 single-choice questions each and a
                  30-minute default timer. Start, pause, resume, expiry submission, results,
                  review, and history work like any other paper.
                </p>
                <p>
                  Daily Quiz papers are downloaded from the cloud and cached on this device so
                  they keep working offline. They do not appear in your personal Test library,
                  and deleting library tests never removes them. If the server is unreachable,
                  the app shows today&apos;s cached copy or your latest downloaded paper with a
                  notice. When no copy is available offline, it explains that the paper has not
                  been downloaded yet.
                </p>
                <p>
                  Teachers and automation authors can upload daily papers through the documented
                  endpoint, JSON payload format, and generator system prompt in{' '}
                  <code>docs/DAILY-QUIZ.md</code>; a complete payload sample is available at{' '}
                  <code>public/samples/sample-daily-quiz.json</code>.
                </p>
              </CardContent>
            </Card>
          </section>

          <section id="import" className="scroll-mt-28">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileJson className="size-4" /> Importing tests
                </CardTitle>
                <CardDescription>
                  Every profile can import. No administrator role is required.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-muted-foreground">
                <ol className="list-decimal space-y-2 pl-5">
                  <li>Open <strong className="text-foreground">Import tests</strong>.</li>
                  <li>
                    Choose a <code>.json</code> file, paste JSON, or load one of the built-in
                    samples. Samples fill the editor in place; they do not download anything.
                  </li>
                  <li>
                    Select <strong className="text-foreground">Validate and preview</strong>. The
                    app checks the schema, cross-references, duplicate IDs, marks, and totals before
                    writing anything.
                  </li>
                  <li>
                    Select <strong className="text-foreground">Import test</strong>. The write is one
                    SQLite transaction; a failure leaves the library unchanged.
                  </li>
                </ol>
                <p>
                  A test is identified by its <code>id</code>. The first import creates version 1.
                  Re-importing identical content for the same version is a safe no-op. Reusing a
                  version number with different content is rejected. Changed content needs a higher
                  <code>version</code>; existing attempts keep the version they started with.
                </p>
                <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-foreground">
                  <p className="font-medium">Duplicate and collision rules</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
                    <li>Same source ID + same version + same content hash: no-op.</li>
                    <li>Same source ID + same version + different content: rejected.</li>
                    <li>Same source ID + older version than the latest: rejected.</li>
                    <li>Same content under a new version: rejected as a duplicate.</li>
                  </ul>
                </div>
                <p>
                  <strong className="text-foreground">Exam sections and library actions.</strong>{' '}
                  Assign a test to <em>ASRB Prelims</em>, <em>ASRB Mains</em>, or{' '}
                  <em>NET English</em> from its card action menu, or filter the library by exam.
                  Exam labels do not change the versioned JSON definition or its content hash.
                  Deleting from the card menu removes the test only from your library and cloud
                  snapshot; long-press a card to select several tests for bulk deletion.
                </p>
                <p>
                  <strong className="text-foreground">Finding another user&apos;s tests.</strong>{' '}
                  Search a username in the Test library to browse that profile&apos;s shared
                  snapshot. Import one test or choose <strong className="text-foreground">Import all
                  tests</strong> to add new tests while skipping tests already in your library.
                </p>
              </CardContent>
            </Card>
          </section>

          <section id="json-format" className="scroll-mt-28">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ListChecks className="size-4" /> Test JSON format
                </CardTitle>
                <CardDescription>
                  This is the complete import format for <code>schemaVersion: &quot;1.0&quot;</code>.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-muted-foreground">
                <ul className="space-y-3 sm:hidden">
                  {fieldReferenceRows.map(([field, required, meaning]) => (
                    <li key={field} className="rounded-lg border bg-background p-3">
                      <div className="flex items-start justify-between gap-2">
                        <code className="min-w-0 break-all font-mono text-xs font-semibold text-foreground">
                          {field}
                        </code>
                        <Badge
                          variant={required === 'Yes' ? 'secondary' : 'outline'}
                          className="shrink-0"
                        >
                          {required === 'Yes' ? 'Required' : 'Optional'}
                        </Badge>
                      </div>
                      <p className="mt-1.5 text-sm">{meaning}</p>
                    </li>
                  ))}
                </ul>
                <div className="hidden sm:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Field</TableHead>
                        <TableHead>Required</TableHead>
                        <TableHead>Meaning</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {fieldReferenceRows.map(([field, required, meaning]) => (
                        <TableRow key={field}>
                          <TableCell className="font-mono text-xs">{field}</TableCell>
                          <TableCell>{required}</TableCell>
                          <TableCell>{meaning}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <p>
                  Every question has <code>id</code>, <code>type</code>, <code>prompt</code>, and
                  <code>marks</code>. Optional fields are <code>explanation</code>,
                  <code>negativeMarks</code>, <code>difficulty</code>, <code>tags</code>, and
                  <code>scoring</code>. Question IDs must be unique across the whole test.
                </p>
                <CodeBlock value={importHelpExampleJson} label="Complete valid import example (two single-choice questions)" />
              </CardContent>
            </Card>
          </section>

          <section id="question-types" className="scroll-mt-28">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <BookOpenCheck className="size-4" /> Question types
                </CardTitle>
                <CardDescription>Six renderers, each with its own answer shape.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3 sm:hidden">
                  {questionTypeRows.map(([type, fields, answer]) => (
                    <li key={type} className="rounded-lg border bg-background p-3">
                      <code className="break-all font-mono text-xs font-semibold text-foreground">
                        {type}
                      </code>
                      <dl className="mt-2 space-y-1.5 text-xs">
                        <div>
                          <dt className="font-medium text-foreground">Required fields</dt>
                          <dd className="break-words">{fields}</dd>
                        </div>
                        <div>
                          <dt className="font-medium text-foreground">Answer shape</dt>
                          <dd className="break-all font-mono">{answer}</dd>
                        </div>
                      </dl>
                    </li>
                  ))}
                </ul>
                <div className="hidden sm:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Type</TableHead>
                        <TableHead>Required fields</TableHead>
                        <TableHead>Answer shape</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {questionTypeRows.map(([type, fields, answer]) => (
                        <TableRow key={type}>
                          <TableCell className="font-mono text-xs">{type}</TableCell>
                          <TableCell className="text-xs">{fields}</TableCell>
                          <TableCell className="font-mono text-xs">{answer}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">
                  Options and items use <code>{'{ id, text }'}</code>. IDs may contain letters,
                  digits, dot, underscore, colon, and hyphen. Option text must be unique inside one
                  question.
                </p>
              </CardContent>
            </Card>
          </section>

          <section id="marks-timing" className="scroll-mt-28">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <HardDrive className="size-4" /> Duration, marks, and timing
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-muted-foreground">
                <p>
                  The deadline is calculated when an attempt starts and stored in SQLite. Reloading,
                  closing the app, or switching profiles does not reset it. When the deadline
                  passes, the attempt is submitted once with reason <code>timer</code>.
                </p>
                <p>
                  A question&apos;s <code>marks</code> are awarded according to its scoring rule.
                  Negative marks apply to incorrect answers when configured. Matching and ordering
                  can award partial credit in <code>partial</code> mode. Unanswered questions score
                  zero and never receive a wrong-answer penalty.
                </p>
                <p>
                  The paper total is the sum of question marks. If <code>totalMarks</code> is present
                  it must match; <code>passingMarks</code> is an absolute mark threshold. When
                  <code>passingMarks</code> is 0, the app uses 40% as the pass line.
                </p>
              </CardContent>
            </Card>
          </section>

          <section id="result-export" className="scroll-mt-28">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Download className="size-4" /> Result export
                </CardTitle>
                <CardDescription>
                  One submitted attempt, exported as <code>examforge-result</code> format version 1.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-muted-foreground">
                <p>
                  Use <strong className="text-foreground">Export JSON</strong> on a result page or
                  <strong className="text-foreground"> Export</strong> in attempt history. The export
                  is built from the immutable attempt snapshot: question text, options, answers,
                  marks, and the test version that actually scored the attempt. Renaming or
                  re-importing the test later does not change an old result export.
                </p>
                <p>
                  The payload is validated against a Zod schema before the file is written. It
                  contains no password hashes, PIN hashes, email addresses, or raw database rows.
                  Unicode text is preserved exactly. The file name is safe on Windows, Android, and
                  the web.
                </p>
                <ul className="list-disc space-y-1 pl-5">
                  <li>Windows: a save dialog chooses the destination.</li>
                  <li>Android: the system share sheet lets you save through the document provider.</li>
                  <li>PWA: a normal browser download.</li>
                </ul>
                <CodeBlock value={exampleResultExportJson} label="Complete valid result export example" />
              </CardContent>
            </Card>
          </section>

          <section id="backup-restore" className="scroll-mt-28">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <FolderLock className="size-4" /> Backup and restore
                </CardTitle>
                <CardDescription>
                  Automatic snapshots plus a portable file you can move between devices.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-muted-foreground">
                <p>
                  ExamForge writes a checksummed JSON snapshot every 15 minutes while it is open,
                  before a schema migration, before a restore, and after each submission or import.
                  Names are timestamped and unique. The app keeps the latest 10 periodic snapshots
                  and the latest 5 daily snapshots. Manual exports and recovery snapshots are never
                  deleted automatically.
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border p-3">
                    <p className="font-medium text-foreground">Windows</p>
                    <p className="mt-1 text-xs">
                      <code>Documents\ExamForge\Backups</code> by default; choose a custom folder in
                      Settings.
                    </p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="font-medium text-foreground">Android</p>
                    <p className="mt-1 text-xs">
                      Automatic snapshots stay in app storage. Use Export backup to save through
                      Android&apos;s document provider (SAF), and Import backup to restore a file.
                    </p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="font-medium text-foreground">PWA</p>
                    <p className="mt-1 text-xs">
                      Snapshots live in this origin&apos;s IndexedDB. Download a portable backup before
                      clearing site data or changing origin.
                    </p>
                  </div>
                </div>
                <p>
                  Restore validates the file format, schema version, checksum, and SQLite structure
                  before staging anything. It first writes a recovery snapshot of the current data,
                  then applies the restore in one transaction. A failed restore rolls back and leaves
                  the current database untouched.
                </p>
                <div className="rounded-lg border border-warning/40 bg-warning/10 p-3">
                  <p className="font-medium text-foreground">Reinstall and device-loss limits</p>
                  <p className="mt-1">
                    Profile snapshots sync to the cloud while a profile is signed in, but
                    uninstalling the Android app or clearing browser site data removes local
                    storage. Keep a portable backup outside the app if you need to survive a
                    reinstall, device reset, or loss. Backups contain salted password and PIN
                    hashes, so store them as carefully as the database itself.
                  </p>
                </div>
              </CardContent>
            </Card>
          </section>

          <section id="data-locations" className="scroll-mt-28">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Database className="size-4" /> Data locations and privacy
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-muted-foreground">
                <dl className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border p-3">
                    <dt className="font-medium text-foreground">Windows desktop</dt>
                    <dd className="mt-1 break-all text-xs">
                      Database: <code>%APPDATA%\examforge\examforge.sqlite</code>
                      <br />
                      Backups: <code>Documents\ExamForge\Backups</code> (custom folder supported)
                    </dd>
                  </div>
                  <div className="rounded-lg border p-3">
                    <dt className="font-medium text-foreground">Android</dt>
                    <dd className="mt-1 text-xs">
                      Database and snapshots in app-private IndexedDB, the same engine as the PWA.
                      The system share sheet is used for explicit exports; the app does not request
                      broad storage access.
                    </dd>
                  </div>
                  <div className="rounded-lg border p-3">
                    <dt className="font-medium text-foreground">PWA / browser</dt>
                    <dd className="mt-1 text-xs">
                      SQLite image and snapshots in this origin&apos;s IndexedDB. A different origin
                      (localhost, 127.0.0.1, or a LAN IP) has a separate database.
                    </dd>
                  </div>
                  <div className="rounded-lg border p-3">
                    <dt className="font-medium text-foreground">Network</dt>
                    <dd className="mt-1 text-xs">
                      No telemetry. Profile snapshots sync to the embedded cloud database for
                      cross-device access and username test discovery. Leaderboards rank results
                      stored in the current database.
                    </dd>
                  </div>
                </dl>
                <Separator />
                <p className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0" />
                  Data is protected by the operating system account and app sandbox. Use device lock
                  and disk encryption, and keep exported backups in a trusted location.
                </p>
              </CardContent>
            </Card>
          </section>

          <section className="scroll-mt-28">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <KeyRound className="size-4" /> Quick troubleshooting
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                <p>
                  <strong className="text-foreground">Import is disabled:</strong> validate the text
                  first. Identical versions are intentionally a no-op.
                </p>
                <p>
                  <strong className="text-foreground">A restore was rejected:</strong> check that the
                  file came from this app, was not edited, and uses a schema version this app
                  supports. The current database is unchanged.
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Badge variant="outline">Schema 2</Badge>
                  <Badge variant="outline">Import format 1.0</Badge>
                  <Badge variant="outline">Result export 1</Badge>
                  <Badge variant="outline">No telemetry</Badge>
                </div>
              </CardContent>
            </Card>
          </section>
        </div>
      </div>
    </div>
  );
}
