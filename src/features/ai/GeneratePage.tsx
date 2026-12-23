import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FileText,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Wand2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { toast } from '@/lib/toast';
import { useServices } from '@/app/ServicesProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorPanel, PageHeader, StatCard } from '@/components/ui/feedback';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { PageLoading, Spinner } from '@/components/ui/spinner';
import type { WeakTopic } from '@/domain/analytics';
import {
  aiDifficultyChoices,
  type AiDifficultyChoice,
  type AiGenerationMode,
  type AiGenerationResult,
} from '@/domain/ai/types';
import { errorMessage } from '@/domain/errors';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { formatDuration } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';
import { AiProviderCard } from './AiProviderCard';

interface ModeOption {
  value: AiGenerationMode;
  label: string;
  description: string;
  icon: LucideIcon;
}

const modes: ModeOption[] = [
  {
    value: 'new_exam',
    label: 'Brand-new exam',
    description: 'A fresh paper on any subject or focus topic.',
    icon: Sparkles,
  },
  {
    value: 'weak_areas',
    label: 'Target weak areas',
    description: 'Uses the topics you answer least accurately.',
    icon: Target,
  },
  {
    value: 'unit_test',
    label: 'Unit test',
    description: 'Type a subject and the chapter or unit.',
    icon: BookOpen,
  },
  {
    value: 'subject_test',
    label: 'Subject test',
    description: 'Type a subject name for a full-subject paper.',
    icon: FileText,
  },
];

const difficultyLabels: Record<AiDifficultyChoice, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  mixed: 'Mixed',
};

export function GeneratePage() {
  const user = useCurrentUser();
  const { ai } = useServices();
  const navigate = useNavigate();
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<AiGenerationResult | null>(null);
  const state = useAsync(async () => {
    const [provider, keyStatus, weakTopics, subjects] = await Promise.all([
      ai.getProvider(),
      ai.keyStatus(),
      ai.weakAreas(user.id),
      ai.subjects(),
    ]);
    return { provider, keyStatus, weakTopics, subjects };
  }, [user.id, refresh]);

  if (state.state.status === 'loading') {
    return <PageLoading label="Loading AI generator…" />;
  }
  if (state.state.status === 'error') {
    return <ErrorPanel message={state.state.message} onRetry={state.reload} />;
  }

  const { keyStatus, weakTopics, subjects } = state.state.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Generate a test"
        description="Bring your own OpenAI-compatible key. Every generated paper is validated before it can be imported, and you review it first."
        actions={
          <Button variant="outline" asChild>
            <Link to="/settings">
              <KeyRound />
              AI provider settings
            </Link>
          </Button>
        }
      />

      {keyStatus.stored ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm">
          {keyStatus.secure ? (
            <ShieldCheck className="size-4 text-success" />
          ) : (
            <AlertTriangle className="size-4 text-warning" />
          )}
          <span className="font-medium">
            {keyStatus.secure ? 'Key stored with OS encryption' : 'Key stored on this device'}
          </span>
          <span className="text-muted-foreground">·</span>
          <span className="text-muted-foreground">
            {keyStatus.secure
              ? 'The renderer never receives the saved key after it is written.'
              : 'Use a scoped, revocable key on shared devices.'}
          </span>
        </div>
      ) : (
        <AiProviderCard onChanged={() => setRefresh((value) => value + 1)} />
      )}

      <GeneratorForm
        keyStatus={keyStatus.stored}
        weakTopics={weakTopics}
        subjects={subjects}
        onGenerated={setResult}
      />

      {result ? (
        <GeneratedPreview
          result={result}
          onDiscard={() => setResult(null)}
          onImport={async () => {
            try {
              const imported = await ai.saveGenerated(user.id, result.definition);
              toast.success('Generated test added to your library');
              navigate(`/tests/${imported.testId}`);
            } catch (error) {
              toast.error(errorMessage(error));
            }
          }}
        />
      ) : null}
    </div>
  );
}

function GeneratorForm({
  keyStatus,
  weakTopics,
  subjects,
  onGenerated,
}: {
  keyStatus: boolean;
  weakTopics: WeakTopic[];
  subjects: string[];
  onGenerated: (result: AiGenerationResult) => void;
}) {
  const user = useCurrentUser();
  const { ai } = useServices();
  const [mode, setMode] = useState<AiGenerationMode>('new_exam');
  const [subject, setSubject] = useState('');
  const [chapter, setChapter] = useState('');
  const [topics, setTopics] = useState('');
  const [questionCount, setQuestionCount] = useState(10);
  const [difficulty, setDifficulty] = useState<AiDifficultyChoice>('mixed');
  const [durationMinutes, setDurationMinutes] = useState(20);
  const [busy, setBusy] = useState(false);

  const needsSubject = mode !== 'weak_areas';
  const needsChapter = mode === 'unit_test';
  const missing =
    (needsSubject && !subject.trim()) ||
    (needsChapter && !chapter.trim()) ||
    !keyStatus;

  async function generate() {
    setBusy(true);
    try {
      const result = await ai.generate(user.id, {
        mode,
        subject: subject.trim() || undefined,
        chapter: chapter.trim() || undefined,
        topics: topics.trim() || undefined,
        questionCount,
        difficulty,
        durationMinutes,
      });
      onGenerated(result);
      toast.success('Test generated. Review it before adding it to the library.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Wand2 className="size-4" />
          What should the AI write?
        </CardTitle>
        <CardDescription>
          Choose a mode, set the paper size, then review the generated questions before importing.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <fieldset>
          <legend className="sr-only">Generation mode</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {modes.map((option) => {
              const Icon = option.icon;
              const selected = mode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setMode(option.value)}
                  aria-pressed={selected}
                  className={cn(
                    'flex items-start gap-3 rounded-lg border p-4 text-left transition-colors',
                    selected
                      ? 'border-primary bg-primary/5'
                      : 'hover:bg-accent/50',
                  )}
                >
                  <span
                    className={cn(
                      'rounded-lg p-2',
                      selected ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{option.label}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {option.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {mode === 'weak_areas' ? (
          <div className="rounded-lg border bg-muted/30 p-4">
            <p className="text-sm font-medium">Weak areas from your previous tests</p>
            {weakTopics.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {weakTopics.map((topic) => (
                  <Badge key={topic.topic} variant={topic.accuracy < 50 ? 'destructive' : 'warning'}>
                    {topic.topic} · {topic.accuracy}%
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                No graded topics yet. Complete a test and answer some questions, or choose another
                mode.
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              The generator receives only these topic names and accuracy values, not your answers or
              personal data.
            </p>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="ai-subject">
              {mode === 'weak_areas' ? 'Subject (optional)' : 'Subject'}
            </Label>
            <Input
              id="ai-subject"
              list="ai-subject-options"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              placeholder={mode === 'subject_test' ? 'e.g. Biology' : 'e.g. Class 10 Science'}
              autoComplete="off"
            />
            <datalist id="ai-subject-options">
              {subjects.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </div>

          {mode === 'unit_test' ? (
            <div className="space-y-2">
              <Label htmlFor="ai-chapter">Chapter or unit</Label>
              <Input
                id="ai-chapter"
                value={chapter}
                onChange={(event) => setChapter(event.target.value)}
                placeholder="e.g. Chemical reactions"
                autoComplete="off"
              />
            </div>
          ) : mode === 'new_exam' ? (
            <div className="space-y-2">
              <Label htmlFor="ai-topics">Focus topics (optional)</Label>
              <Input
                id="ai-topics"
                value={topics}
                onChange={(event) => setTopics(event.target.value)}
                placeholder="e.g. fractions, decimals, word problems"
                autoComplete="off"
              />
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="ai-extra-topics">Focus topics (optional)</Label>
              <Input
                id="ai-extra-topics"
                value={topics}
                onChange={(event) => setTopics(event.target.value)}
                placeholder="e.g. diagrams, definitions"
                autoComplete="off"
              />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="ai-count">Questions</Label>
            <Input
              id="ai-count"
              type="number"
              min={3}
              max={50}
              value={questionCount}
              onChange={(event) => setQuestionCount(Number(event.target.value))}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="ai-duration">Duration (minutes)</Label>
            <Input
              id="ai-duration"
              type="number"
              min={5}
              max={240}
              value={durationMinutes}
              onChange={(event) => setDurationMinutes(Number(event.target.value))}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="ai-difficulty">Difficulty</Label>
            <Select
              id="ai-difficulty"
              value={difficulty}
              onChange={(event) => setDifficulty(event.target.value as AiDifficultyChoice)}
            >
              {aiDifficultyChoices.map((option) => (
                <option key={option} value={option}>
                  {difficultyLabels[option]}
                </option>
              ))}
            </Select>
          </div>

          {mode === 'subject_test' || mode === 'weak_areas' ? (
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="ai-instructions-extra">Anything specific? (optional)</Label>
              <Textarea
                id="ai-instructions-extra"
                value={topics}
                onChange={(event) => setTopics(event.target.value)}
                placeholder="e.g. emphasise numerical problems and definitions"
                className="min-h-20"
              />
            </div>
          ) : null}
        </div>

        {!keyStatus ? (
          <p className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-muted-foreground">
            Add an API key above to enable generation. You can also manage it in Settings.
          </p>
        ) : null}

        <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            The request is wrapped as untrusted data and the response is checked against the same
            schema as imported tests.
          </p>
          <Button
            type="button"
            onClick={() => void generate()}
            disabled={busy || missing}
            className="sm:min-w-44"
          >
            {busy ? <Spinner /> : <Sparkles />}
            {busy ? 'Generating…' : 'Generate test'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function GeneratedPreview({
  result,
  onDiscard,
  onImport,
}: {
  result: AiGenerationResult;
  onDiscard: () => void;
  onImport: () => Promise<void>;
}) {
  const [importing, setImporting] = useState(false);
  const questions = result.definition.sections.flatMap((section) => section.questions);

  async function importTest() {
    setImporting(true);
    try {
      await onImport();
    } finally {
      setImporting(false);
    }
  }

  return (
    <Card className="border-primary/30">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="text-base">{result.definition.title}</CardTitle>
            <CardDescription>{result.definition.description}</CardDescription>
          </div>
          <Badge variant="success">
            <CheckCircle2 className="size-3.5" /> Validated
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Questions" value={questions.length} />
          <StatCard label="Total marks" value={result.definition.totalMarks ?? 0} />
          <StatCard
            label="Duration"
            value={formatDuration(result.definition.durationSeconds)}
          />
          <StatCard
            label="Difficulty"
            value={difficultyLabels[result.definition.difficulty]}
          />
        </div>

        {result.weakTopics.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Targeted weak areas:</span>
            {result.weakTopics.map((topic) => (
              <Badge key={topic.topic} variant="warning">
                {topic.topic} · {topic.accuracy}%
              </Badge>
            ))}
          </div>
        ) : null}

        {result.warnings.length > 0 ? (
          <div className="rounded-lg border border-warning/30 bg-warning/10 p-3">
            <p className="flex items-center gap-2 text-sm font-medium text-warning">
              <AlertTriangle className="size-4" /> Review before using
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {result.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">
            Preview questions ({questions.length})
          </summary>
          <ol className="mt-3 space-y-3">
            {questions.slice(0, 5).map((question, index) => (
              <li key={question.id} className="text-sm">
                <p className="font-medium">
                  {index + 1}. {question.prompt}
                </p>
                {question.type === 'single_choice' ? (
                  <ul className="mt-1 grid gap-1 pl-4 text-muted-foreground sm:grid-cols-2">
                    {question.options.map((option) => (
                      <li key={option.id}>
                        {option.id}. {option.text}
                        {option.id === question.correctOptionId ? (
                          <span className="ml-1 text-success">✓</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : question.type === 'true_false' ? (
                  <p className="mt-1 pl-4 text-muted-foreground">
                    Answer: {question.correctAnswer ? 'True' : 'False'}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
          {questions.length > 5 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Showing the first 5 questions. The full paper is imported exactly as validated.
            </p>
          ) : null}
        </details>

        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onDiscard} disabled={importing}>
            <RefreshCw />
            Discard and generate again
          </Button>
          <Button type="button" onClick={() => void importTest()} disabled={importing}>
            {importing ? <Spinner /> : <Plus />}
            Add to library
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
