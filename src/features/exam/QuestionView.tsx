import { ArrowDown, ArrowUp, Check, Flag, X } from 'lucide-react';
import type { QuestionSnapshot } from '@/domain/questions/shared';
import { isRecord } from '@/domain/questions/shared';
import { MarkdownContent } from '@/components/markdown/MarkdownContent';
import { Checkbox, Select } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/cn';

function selectedOptionId(answer: unknown): string | null {
  if (isRecord(answer) && typeof answer.optionId === 'string') return answer.optionId;
  return null;
}

function selectedOptionIds(answer: unknown): string[] {
  if (isRecord(answer) && Array.isArray(answer.optionIds)) {
    return answer.optionIds.filter((value): value is string => typeof value === 'string');
  }
  return [];
}

function selectedBoolean(answer: unknown): boolean | null {
  if (isRecord(answer) && typeof answer.value === 'boolean') return answer.value;
  return null;
}

function selectedPairs(answer: unknown): Record<string, string> {
  if (isRecord(answer) && isRecord(answer.pairs)) {
    const pairs: Record<string, string> = {};
    for (const [left, right] of Object.entries(answer.pairs)) {
      if (typeof right === 'string') pairs[left] = right;
    }
    return pairs;
  }
  return {};
}

function selectedOrder(question: QuestionSnapshot, answer: unknown): string[] {
  if (isRecord(answer) && Array.isArray(answer.order)) {
    const valid = new Set(
      question.type === 'ordering' ? question.items.map((item) => item.id) : [],
    );
    const order = answer.order.filter(
      (value): value is string => typeof value === 'string' && valid.has(value),
    );
    if (order.length === valid.size) return order;
  }
  return question.type === 'ordering' ? question.items.map((item) => item.id) : [];
}

export function QuestionPrompt({ question }: { question: QuestionSnapshot }) {
  return (
    <div className="space-y-3">
      <MarkdownContent content={question.prompt} />
      {question.type === 'assertion_reason' ? (
        <div className="space-y-3">
          <div className="rounded-lg border bg-muted/40 p-4">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Assertion
            </p>
            <MarkdownContent content={question.assertion} />
          </div>
          <div className="rounded-lg border bg-muted/40 p-4">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Reason
            </p>
            <MarkdownContent content={question.reason} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

const optionLabelClass =
  'flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-accent/40';

export function QuestionAnswerInput({
  question,
  answer,
  onChange,
}: {
  question: QuestionSnapshot;
  answer: unknown;
  onChange: (answer: unknown) => void;
}) {
  switch (question.type) {
    case 'single_choice':
    case 'assertion_reason': {
      const selected = selectedOptionId(answer);
      return (
        <div className="space-y-2" role="radiogroup" aria-label="Answer options">
          {question.options.map((option, index) => (
            <label
              key={option.id}
              className={cn(optionLabelClass, selected === option.id && 'border-primary bg-primary/5')}
            >
              <input
                type="radio"
                name={`question-${question.id}`}
                value={option.id}
                checked={selected === option.id}
                onChange={() => onChange({ optionId: option.id })}
                className="mt-1 accent-primary"
              />
              <span className="flex min-w-0 gap-2">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold">
                  {String.fromCharCode(65 + index)}
                </span>
                <MarkdownContent content={option.text} />
              </span>
            </label>
          ))}
        </div>
      );
    }
    case 'multiple_choice': {
      const selected = selectedOptionIds(answer);
      return (
        <div className="space-y-2" role="group" aria-label="Answer options">
          <p className="text-xs text-muted-foreground">Select every correct option.</p>
          {question.options.map((option, index) => {
            const checked = selected.includes(option.id);
            return (
              <label
                key={option.id}
                className={cn(optionLabelClass, checked && 'border-primary bg-primary/5')}
              >
                <Checkbox
                  checked={checked}
                  onChange={(event) => {
                    const next = event.target.checked
                      ? [...selected, option.id]
                      : selected.filter((id) => id !== option.id);
                    onChange({ optionIds: next });
                  }}
                  className="mt-1"
                />
                <span className="flex min-w-0 gap-2">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border text-[11px] font-semibold">
                    {String.fromCharCode(65 + index)}
                  </span>
                  <MarkdownContent content={option.text} />
                </span>
              </label>
            );
          })}
        </div>
      );
    }
    case 'true_false': {
      const selected = selectedBoolean(answer);
      return (
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Answer options">
          {[
            { value: true, label: 'True' },
            { value: false, label: 'False' },
          ].map((option) => (
            <label
              key={String(option.value)}
              className={cn(
                optionLabelClass,
                selected === option.value && 'border-primary bg-primary/5',
              )}
            >
              <input
                type="radio"
                name={`question-${question.id}`}
                checked={selected === option.value}
                onChange={() => onChange({ value: option.value })}
                className="mt-1 accent-primary"
              />
              <span className="font-medium">{option.label}</span>
            </label>
          ))}
        </div>
      );
    }
    case 'match_the_following': {
      const pairs = selectedPairs(answer);
      return (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Match each item on the left to one item on the right.
          </p>
          {question.leftItems.map((left) => (
            <div key={left.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_220px] sm:items-center">
              <div className="flex gap-2">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold">
                  {left.id}
                </span>
                <MarkdownContent content={left.text} />
              </div>
              <Select
                value={pairs[left.id] ?? ''}
                onChange={(event) => {
                  const next = { ...pairs };
                  if (event.target.value) next[left.id] = event.target.value;
                  else delete next[left.id];
                  onChange({ pairs: next });
                }}
                aria-label={`Match for ${left.id}`}
              >
                <option value="">Not matched</option>
                {question.rightItems.map((right) => (
                  <option key={right.id} value={right.id}>
                    {right.id} — {right.text.replace(/[#*_`]/g, '').slice(0, 80)}
                  </option>
                ))}
              </Select>
            </div>
          ))}
        </div>
      );
    }
    case 'ordering': {
      const order = selectedOrder(question, answer);
      const items = order
        .map((id) => question.items.find((item) => item.id === id))
        .filter((item): item is (typeof question.items)[number] => Boolean(item));
      return (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Use the arrow buttons to arrange the items in the correct order. The current arrangement
            is saved when you move an item.
          </p>
          {items.map((item, index) => (
            <div
              key={item.id}
              className="flex items-center gap-3 rounded-lg border p-3"
            >
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <MarkdownContent content={item.text} className="text-sm" />
              </div>
              <div className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Move ${item.id} up`}
                  disabled={index === 0}
                  onClick={() => {
                    const next = [...order];
                    const previous = next[index - 1];
                    next[index - 1] = item.id;
                    next[index] = previous ?? item.id;
                    onChange({ order: next });
                  }}
                >
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Move ${item.id} down`}
                  disabled={index === items.length - 1}
                  onClick={() => {
                    const next = [...order];
                    const following = next[index + 1];
                    next[index + 1] = item.id;
                    next[index] = following ?? item.id;
                    onChange({ order: next });
                  }}
                >
                  <ArrowDown />
                </Button>
              </div>
            </div>
          ))}
        </div>
      );
    }
    default:
      return null;
  }
}

const reviewOptionClass =
  'flex items-start gap-3 rounded-lg border p-3 text-sm';

export function QuestionReview({
  question,
  answer,
  correct,
}: {
  question: QuestionSnapshot;
  answer: unknown;
  correct: boolean | null;
}) {
  const pairs = selectedPairs(answer);
  const order = selectedOrder(question, answer);

  return (
    <div className="space-y-3">
      <QuestionPrompt question={question} />
      {question.type === 'single_choice' || question.type === 'assertion_reason' ? (
        <div className="space-y-2">
          {question.options.map((option) => {
            const isSelected = selectedOptionId(answer) === option.id;
            const isCorrect = question.correctOptionId === option.id;
            return (
              <div
                key={option.id}
                className={cn(
                  reviewOptionClass,
                  isCorrect && 'border-success/50 bg-success/10',
                  isSelected && !isCorrect && 'border-destructive/50 bg-destructive/10',
                )}
              >
                <span className="mt-0.5">
                  {isCorrect ? (
                    <Check className="size-4 text-success" />
                  ) : isSelected ? (
                    <X className="size-4 text-destructive" />
                  ) : (
                    <span className="block size-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <MarkdownContent content={option.text} />
                  <div className="mt-1 flex gap-2 text-xs text-muted-foreground">
                    {isSelected ? <span>Your answer</span> : null}
                    {isCorrect ? <span>Correct answer</span> : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {question.type === 'multiple_choice' ? (
        <div className="space-y-2">
          {question.options.map((option) => {
            const isSelected = selectedOptionIds(answer).includes(option.id);
            const isCorrect = question.correctOptionIds.includes(option.id);
            return (
              <div
                key={option.id}
                className={cn(
                  reviewOptionClass,
                  isCorrect && 'border-success/50 bg-success/10',
                  isSelected && !isCorrect && 'border-destructive/50 bg-destructive/10',
                )}
              >
                <span className="mt-0.5">
                  {isCorrect ? (
                    <Check className="size-4 text-success" />
                  ) : isSelected ? (
                    <X className="size-4 text-destructive" />
                  ) : (
                    <span className="block size-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <MarkdownContent content={option.text} />
                  <div className="mt-1 flex gap-2 text-xs text-muted-foreground">
                    {isSelected ? <span>Selected</span> : null}
                    {isCorrect ? <span>Correct option</span> : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {question.type === 'true_false' ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {[true, false].map((value) => {
            const isSelected = selectedBoolean(answer) === value;
            const isCorrect = question.correctAnswer === value;
            return (
              <div
                key={String(value)}
                className={cn(
                  reviewOptionClass,
                  isCorrect && 'border-success/50 bg-success/10',
                  isSelected && !isCorrect && 'border-destructive/50 bg-destructive/10',
                )}
              >
                {isCorrect ? (
                  <Check className="mt-0.5 size-4 text-success" />
                ) : isSelected ? (
                  <X className="mt-0.5 size-4 text-destructive" />
                ) : (
                  <span className="mt-0.5 block size-4" />
                )}
                <div>
                  <p className="font-medium">{value ? 'True' : 'False'}</p>
                  <p className="text-xs text-muted-foreground">
                    {isSelected ? 'Your answer · ' : ''}
                    {isCorrect ? 'Correct answer' : ''}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {question.type === 'match_the_following' ? (
        <div className="space-y-2">
          {question.leftItems.map((left) => {
            const expected = question.correctPairs.find((pair) => pair.leftId === left.id)?.rightId;
            const actual = pairs[left.id];
            const isCorrect = expected === actual;
            return (
              <div
                key={left.id}
                className={cn(
                  reviewOptionClass,
                  isCorrect ? 'border-success/50 bg-success/10' : 'border-destructive/40 bg-destructive/5',
                )}
              >
                <div className="min-w-0 flex-1">
                  <MarkdownContent content={left.text} />
                  <p className="mt-1 text-xs text-muted-foreground">
                    Your match: {actual ?? 'Not matched'} · Correct: {expected ?? '—'}
                  </p>
                </div>
                {isCorrect ? (
                  <Check className="size-4 text-success" />
                ) : (
                  <X className="size-4 text-destructive" />
                )}
              </div>
            );
          })}
        </div>
      ) : null}

      {question.type === 'ordering' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border p-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Your order
            </p>
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {order.map((id) => (
                <li key={id}>{question.items.find((item) => item.id === id)?.text ?? id}</li>
              ))}
            </ol>
          </div>
          <div className="rounded-lg border border-success/40 bg-success/5 p-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-success">
              Correct order
            </p>
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {question.correctOrder.map((id) => (
                <li key={id}>{question.items.find((item) => item.id === id)?.text ?? id}</li>
              ))}
            </ol>
          </div>
        </div>
      ) : null}

      {correct === false ? (
        <p className="flex items-center gap-2 text-xs text-destructive">
          <Flag className="size-3.5" />
          This answer did not earn the full available marks.
        </p>
      ) : null}

      {question.explanation ? (
        <div className="rounded-lg border bg-muted/40 p-4">
          <p className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <Badge variant="outline">Explanation</Badge>
          </p>
          <MarkdownContent content={question.explanation} />
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">No explanation was provided for this question.</p>
      )}
    </div>
  );
}
