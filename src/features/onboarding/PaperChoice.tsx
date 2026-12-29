import { targetPapers } from '@/domain/auth';
import { cn } from '@/lib/cn';

export interface PaperChoiceOption {
  value: string;
  label: string;
  description: string;
}

const PAPER_DESCRIPTIONS: Record<string, string> = {
  'ASRB Prelims':
    'General awareness, current events, India and neighbouring countries, and General English.',
  'ASRB Mains': 'Daily ASRB Mains-focused General Knowledge and English practice.',
  'NET English': 'Daily NET English literature and language practice.',
};

/**
 * Builds the selectable target-paper list from Exam Library sections. Known papers get
 * tailored copy; every other admin-created exam type gets a sensible default.
 */
export function buildPaperOptions(papers: readonly string[]): PaperChoiceOption[] {
  const seen = new Set<string>();
  const options: PaperChoiceOption[] = [];
  for (const raw of papers) {
    const value = raw.trim().replace(/\s+/g, ' ');
    if (value.length < 2) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({
      value,
      label: value,
      description:
        PAPER_DESCRIPTIONS[value] ?? `Daily ${value} practice and exam preparation.`,
    });
  }
  if (options.length > 0) return options;
  return targetPapers.map((paper) => ({
    value: paper,
    label: paper,
    description: PAPER_DESCRIPTIONS[paper] ?? `Daily ${paper} practice and exam preparation.`,
  }));
}

export function PaperChoiceGroup({
  name,
  value,
  onChange,
  papers,
  disabled = false,
}: {
  name: string;
  value: string | null;
  onChange: (paper: string) => void;
  papers: readonly string[];
  disabled?: boolean;
}) {
  const options = buildPaperOptions(papers);
  return (
    <fieldset disabled={disabled}>
      <legend className="sr-only">Target paper</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <label
              key={option.value}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors',
                selected ? 'border-primary bg-primary/5' : 'hover:bg-accent/50',
                disabled && 'cursor-not-allowed opacity-60',
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                disabled={disabled}
                className="mt-1 accent-primary"
              />
              <span>
                <span className="block text-sm font-medium">{option.label}</span>
                <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                  {option.description}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
