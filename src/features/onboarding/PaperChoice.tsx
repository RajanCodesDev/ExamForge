import { targetPapers, type TargetPaper } from '@/domain/auth';
import { cn } from '@/lib/cn';

export const paperChoices: ReadonlyArray<{
  value: TargetPaper;
  label: string;
  description: string;
}> = [
  {
    value: 'ASRB Prelims',
    label: 'ASRB Prelims',
    description:
      'General awareness, current events, India and neighbouring countries, and General English.',
  },
  {
    value: 'ASRB Mains',
    label: 'ASRB Mains',
    description: 'Daily ASRB Mains-focused General Knowledge and English practice.',
  },
];

if (paperChoices.length !== targetPapers.length) {
  throw new Error('Every supported target paper needs onboarding copy');
}

export function PaperChoiceGroup({
  name,
  value,
  onChange,
  disabled = false,
}: {
  name: string;
  value: TargetPaper | null;
  onChange: (paper: TargetPaper) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="sr-only">Target paper</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {paperChoices.map((option) => {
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
