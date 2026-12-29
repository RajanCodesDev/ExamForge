import { useMemo, useState } from 'react';
import { Check, ClipboardCopy, FileJson } from 'lucide-react';
import { toast } from '@/lib/toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import {
  DAILY_QUIZ_SECTION_KEYS,
  buildDailyQuizPrompt,
  dailyQuizSectionPromptMeta,
  localDateString,
  validateDailyQuizPromptInput,
  type DailyQuizPromptCounts,
  type DailyQuizSectionKey,
} from '@/domain/dailyQuiz';
import type { ExamSection } from '@/domain/entities';

type CountInputs = Record<DailyQuizSectionKey, string>;

function parseNumber(value: string): number {
  if (value.trim() === '') return Number.NaN;
  return Number(value);
}

export function DailyQuizPromptCard({ sections }: { sections: ExamSection[] }) {
  const [paper, setPaper] = useState('');
  const [date, setDate] = useState(() => localDateString());
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [counts, setCounts] = useState<CountInputs>({
    gk: '15',
    english: '15',
    generalAgriculture: '0',
    quantitativeAptitude: '0',
  });
  const [copied, setCopied] = useState(false);

  const sectionTitles = sections.map((section) => section.title);
  const selectedPaper = sectionTitles.includes(paper) ? paper : (sectionTitles[0] ?? '');

  const parsedCounts = useMemo(
    () =>
      Object.fromEntries(
        DAILY_QUIZ_SECTION_KEYS.map((key) => [key, parseNumber(counts[key])]),
      ) as DailyQuizPromptCounts,
    [counts],
  );
  const durationSeconds = parseNumber(durationMinutes) * 60;
  const promptInput = {
    paper: selectedPaper,
    date,
    durationSeconds,
    counts: parsedCounts,
  };
  const errors = validateDailyQuizPromptInput(promptInput);
  const prompt = errors.length === 0 ? buildDailyQuizPrompt(promptInput) : '';
  const totalQuestions = DAILY_QUIZ_SECTION_KEYS.reduce(
    (sum, key) => sum + (Number.isInteger(parsedCounts[key]) && parsedCounts[key] > 0 ? parsedCounts[key] : 0),
    0,
  );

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
          Pick an exam library, choose how many questions each section should have, and copy a
          ready prompt with the starter JSON format for AI generation.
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
                  onChange={(event) => setPaper(event.target.value)}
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
                  onChange={(event) => setDate(event.target.value)}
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
                  onChange={(event) => setDurationMinutes(event.target.value)}
                />
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">
                Questions per section{' '}
                <span className="font-normal text-muted-foreground">
                  (0 omits a section; max 100 each, 200 total)
                </span>
              </legend>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {DAILY_QUIZ_SECTION_KEYS.map((key) => (
                  <div key={key} className="space-y-1.5">
                    <Label htmlFor={`daily-quiz-count-${key}`}>
                      {dailyQuizSectionPromptMeta[key].title}
                    </Label>
                    <Input
                      id={`daily-quiz-count-${key}`}
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      value={counts[key]}
                      onChange={(event) =>
                        setCounts((previous) => ({ ...previous, [key]: event.target.value }))
                      }
                    />
                  </div>
                ))}
              </div>
            </fieldset>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge variant={totalQuestions > 0 && totalQuestions <= 200 ? 'secondary' : 'outline'}>
                  {totalQuestions} question{totalQuestions === 1 ? '' : 's'} total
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
                rows={20}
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
