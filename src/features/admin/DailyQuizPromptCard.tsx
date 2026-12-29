import { useEffect, useMemo, useState } from 'react';
import { Check, ClipboardCopy, FileJson, Plus, Trash2 } from 'lucide-react';
import { toast } from '@/lib/toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import {
  buildDailyQuizPrompt,
  defaultDailyQuizPromptSubjects,
  localDateString,
  validateDailyQuizPromptInput,
  type DailyQuizPromptSubject,
} from '@/domain/dailyQuiz';
import type { ExamSection } from '@/domain/entities';

interface SubjectRow {
  id: number;
  title: string;
  count: string;
}

let nextSubjectRowId = 1;

function createSubjectRow(title: string, count: string): SubjectRow {
  return { id: nextSubjectRowId++, title, count };
}

function defaultSubjectRows(): SubjectRow[] {
  return defaultDailyQuizPromptSubjects.map((subject) =>
    createSubjectRow(subject.title, String(subject.count)),
  );
}

const STORAGE_PREFIX = 'examforge.dailyQuizPrompt.subjects.v1:';

function loadSubjectRows(paper: string): SubjectRow[] | null {
  if (!paper || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${paper}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const rows: SubjectRow[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') return null;
      const record = item as Record<string, unknown>;
      if (typeof record.title !== 'string') return null;
      const count =
        typeof record.count === 'string' || typeof record.count === 'number'
          ? String(record.count)
          : '';
      rows.push(createSubjectRow(record.title, count));
    }
    return rows;
  } catch {
    return null;
  }
}

function saveSubjectRows(paper: string, rows: SubjectRow[]): void {
  if (!paper || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${paper}`,
      JSON.stringify(rows.map((row) => ({ title: row.title, count: row.count }))),
    );
  } catch {
    // Local persistence is a convenience only; the prompt still works without it.
  }
}

function parseNumber(value: string): number {
  if (value.trim() === '') return Number.NaN;
  return Number(value);
}

export function DailyQuizPromptCard({ sections }: { sections: ExamSection[] }) {
  const initialPaper = sections[0]?.title ?? '';
  const [paper, setPaper] = useState(initialPaper);
  const [date, setDate] = useState(() => localDateString());
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [rows, setRows] = useState<SubjectRow[]>(
    () => loadSubjectRows(initialPaper) ?? defaultSubjectRows(),
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    saveSubjectRows(paper, rows);
  }, [paper, rows]);

  const sectionTitles = sections.map((section) => section.title);
  const selectedPaper = sectionTitles.includes(paper) ? paper : (sectionTitles[0] ?? '');

  const parsedSubjects = useMemo(
    () =>
      rows.map((row) => ({
        title: row.title,
        count: parseNumber(row.count),
      })) as DailyQuizPromptSubject[],
    [rows],
  );
  const durationSeconds = parseNumber(durationMinutes) * 60;
  const promptInput = {
    paper: selectedPaper,
    date,
    durationSeconds,
    subjects: parsedSubjects,
  };
  const errors = validateDailyQuizPromptInput(promptInput);
  const prompt = errors.length === 0 ? buildDailyQuizPrompt(promptInput) : '';
  const totalQuestions = parsedSubjects.reduce(
    (sum, subject) =>
      sum + (Number.isInteger(subject.count) && subject.count > 0 ? subject.count : 0),
    0,
  );

  function changePaper(nextPaper: string) {
    setCopied(false);
    setPaper(nextPaper);
    setRows(loadSubjectRows(nextPaper) ?? defaultSubjectRows());
  }

  function addSubject() {
    setCopied(false);
    setRows((previous) => [...previous, createSubjectRow('', '10')]);
  }

  function updateSubject(id: number, patch: Partial<Pick<SubjectRow, 'title' | 'count'>>) {
    setCopied(false);
    setRows((previous) =>
      previous.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  }

  function removeSubject(id: number) {
    setCopied(false);
    setRows((previous) => (previous.length <= 1 ? previous : previous.filter((row) => row.id !== id)));
  }

  async function copyPrompt() {
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      toast.success('Daily Quiz prompt copied');
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      toast.error('Clipboard access was blocked. Select the prompt and copy it manually.');
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <FileJson className="size-4" />
          Daily Quiz AI prompt
        </CardTitle>
        <CardDescription>
          Pick an exam library, add or remove subjects, set the question count for each subject,
          and copy a ready prompt with the matching starter JSON format for AI generation. Subject
          layouts are remembered per exam paper in this browser.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {sections.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Create an exam library above before generating a Daily Quiz prompt.
          </p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="daily-quiz-prompt-paper">Exam paper</Label>
                <Select
                  id="daily-quiz-prompt-paper"
                  value={selectedPaper}
                  onChange={(event) => changePaper(event.target.value)}
                >
                  {sectionTitles.map((title) => (
                    <option key={title} value={title}>
                      {title}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="daily-quiz-prompt-date">Quiz date</Label>
                <Input
                  id="daily-quiz-prompt-date"
                  type="date"
                  value={date}
                  onChange={(event) => {
                    setCopied(false);
                    setDate(event.target.value);
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="daily-quiz-prompt-duration">Duration (minutes)</Label>
                <Input
                  id="daily-quiz-prompt-duration"
                  type="number"
                  min={5}
                  max={120}
                  step={1}
                  value={durationMinutes}
                  onChange={(event) => {
                    setCopied(false);
                    setDurationMinutes(event.target.value);
                  }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium">Subjects and questions</p>
                <p className="text-xs text-muted-foreground">
                  1–100 questions per subject, maximum 200 total. Add or remove subjects to match
                  this exam&apos;s paper pattern.
                </p>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={addSubject}>
                <Plus />
                Add subject
              </Button>
            </div>

            <div className="space-y-2">
              {rows.map((row, index) => (
                <div
                  key={row.id}
                  className="flex flex-wrap items-end gap-2 rounded-lg border p-2"
                >
                  <div className="min-w-[180px] flex-1 space-y-1">
                    <Label htmlFor={`daily-quiz-subject-title-${row.id}`}>
                      Subject {index + 1}
                    </Label>
                    <Input
                      id={`daily-quiz-subject-title-${row.id}`}
                      value={row.title}
                      placeholder="e.g. English Literature"
                      onChange={(event) => updateSubject(row.id, { title: event.target.value })}
                    />
                  </div>
                  <div className="w-28 space-y-1">
                    <Label htmlFor={`daily-quiz-subject-count-${row.id}`}>Questions</Label>
                    <Input
                      id={`daily-quiz-subject-count-${row.id}`}
                      type="number"
                      min={1}
                      max={100}
                      step={1}
                      value={row.count}
                      onChange={(event) => updateSubject(row.id, { count: event.target.value })}
                    />
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    aria-label={`Remove subject ${index + 1}`}
                    title="Remove subject"
                    onClick={() => removeSubject(row.id)}
                    disabled={rows.length <= 1}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge variant={totalQuestions > 0 && totalQuestions <= 200 ? 'secondary' : 'outline'}>
                  {rows.length} subject{rows.length === 1 ? '' : 's'} · {totalQuestions} question
                  {totalQuestions === 1 ? '' : 's'} total
                </Badge>
                {errors.length > 0 ? (
                  <span role="alert" className="text-destructive">
                    {errors[0]}
                  </span>
                ) : (
                  <span>Includes the strict starter JSON schema for the AI.</span>
                )}
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void copyPrompt()}
                disabled={!prompt}
                aria-label="Copy Daily Quiz AI prompt"
              >
                {copied ? <Check /> : <ClipboardCopy />}
                {copied ? 'Copied' : 'Copy prompt'}
              </Button>
            </div>

            {prompt ? (
              <Textarea
                readOnly
                value={prompt}
                rows={22}
                className="font-mono text-xs leading-relaxed"
                aria-label="Daily Quiz AI prompt"
                onFocus={(event) => event.currentTarget.select()}
              />
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
