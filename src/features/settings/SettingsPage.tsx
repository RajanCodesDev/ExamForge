import { useState } from 'react';
import { Check, Cloud, Info, Monitor, Moon, Sun, Target } from 'lucide-react';
import { toast } from '@/lib/toast';
import { useServices } from '@/app/ServicesProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/feedback';
import { Spinner } from '@/components/ui/spinner';
import { targetPapers, type TargetPaper } from '@/domain/auth';
import { errorMessage } from '@/domain/errors';
import { useAsync } from '@/hooks/useAsync';
import { detectRuntime } from '@/platform/runtime';
import { useThemeStore, type ThemeMode } from '@/stores/theme';
import { useAuthStore, useCurrentUser } from '@/stores/auth';
import { cn } from '@/lib/cn';
import { AiProviderCard } from '@/features/ai/AiProviderCard';
import { PaperChoiceGroup } from '@/features/onboarding/PaperChoice';

const themeOptions: { value: ThemeMode; label: string; description: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', description: 'Always use the light palette.', icon: Sun },
  { value: 'dark', label: 'Dark', description: 'Always use the dark palette.', icon: Moon },
  { value: 'system', label: 'System', description: 'Follow this device appearance.', icon: Monitor },
];

export function SettingsPage() {
  const user = useCurrentUser();
  const { auth, testLibrary } = useServices();
  const updateUser = useAuthStore((state) => state.updateUser);
  const mode = useThemeStore((state) => state.mode);
  const setMode = useThemeStore((state) => state.setMode);
  const [paper, setPaper] = useState<TargetPaper | null>(user.targetPaper);
  const [savingPaper, setSavingPaper] = useState(false);
  const [paperError, setPaperError] = useState<string | null>(null);
  const sections = useAsync(() => testLibrary.examSections(), []);
  const loadingPapers = sections.state.status === 'loading';
  const sectionTitles =
    sections.state.status === 'success' ? sections.state.data.map((section) => section.title) : [];
  const paperOptions = [
    ...(sectionTitles.length > 0 ? sectionTitles : [...targetPapers]),
    ...(user.targetPaper ? [user.targetPaper] : []),
    ...(paper ? [paper] : []),
  ];

  async function savePaper() {
    if (!paper) return;
    setSavingPaper(true);
    setPaperError(null);
    try {
      const updated = await auth.setTargetPaper(user.id, paper);
      updateUser(updated);
      toast.success(`Target paper saved as ${updated.targetPaper}.`);
    } catch (error) {
      const message = errorMessage(error);
      setPaperError(message);
      toast.error(message);
    } finally {
      setSavingPaper(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Target paper, appearance, AI generation, and environment details."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="size-4" />
            Target paper
          </CardTitle>
          <CardDescription>
            Daily Quiz shows the paper for this choice each day. You can change this paper
            anytime here.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loadingPapers ? (
            <div className="flex items-center gap-2 rounded-lg border p-4 text-sm text-muted-foreground">
              <Spinner />
              Loading exam papers…
            </div>
          ) : (
            <PaperChoiceGroup
              name="settings-target-paper"
              value={paper}
              onChange={(value) => {
                setPaper(value);
                setPaperError(null);
              }}
              papers={paperOptions}
              disabled={savingPaper}
            />
          )}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>Current paper:</span>
              <Badge variant={user.targetPaper ? 'default' : 'outline'}>
                {user.targetPaper ?? 'Not set'}
              </Badge>
            </div>
            <Button
              type="button"
              onClick={() => void savePaper()}
              disabled={savingPaper || loadingPapers || !paper || paper === user.targetPaper}
            >
              {savingPaper ? <Spinner /> : <Check />}
              Save paper
            </Button>
          </div>
          {paperError ? (
            <p role="alert" className="text-sm text-destructive">
              {paperError}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <AiProviderCard />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Appearance</CardTitle>
          <CardDescription>The theme applies immediately and is remembered on this device.</CardDescription>
        </CardHeader>
        <CardContent>
                    <div className="rounded-xl border bg-primary/5 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium">UI theme preview</p>
                <p className="text-xs text-muted-foreground">See how each page/section looks in light and dark mode using the Calm Focus theme.</p>
              </div>
              <a className="inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium shadow-sm hover:bg-accent" href="#/design-preview">Open preview</a>
            </div>
          </div>
<fieldset>
            <legend className="sr-only">Theme</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {themeOptions.map((option) => {
                const Icon = option.icon;
                const selected = mode === option.value;
                return (
                  <label
                    key={option.value}
                    className={cn(
                      'flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors',
                      selected ? 'border-primary bg-primary/5' : 'hover:bg-accent/50',
                    )}
                  >
                    <input
                      type="radio"
                      name="theme"
                      value={option.value}
                      checked={selected}
                      onChange={() => setMode(option.value)}
                      className="mt-1 accent-primary"
                    />
                    <span>
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <Icon className="size-4" />
                        {option.label}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {option.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Cloud className="size-4" />
            Cloud database
          </CardTitle>
          <CardDescription>
            Tests, attempts, results, and profiles are stored in Supabase Postgres. No local
            database snapshots are kept.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Database</dt>
              <dd className="font-medium">Supabase Postgres</dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Runtime</dt>
              <dd className="font-medium capitalize">{detectRuntime()}</dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">App version</dt>
              <dd className="font-medium">{__APP_VERSION__}</dd>
            </div>
          </dl>
          <p className="text-xs text-muted-foreground">
            Data is saved directly to the cloud database as you work. There is no periodic snapshot
            job and no per-profile snapshot copy, so storage is only used for active app data.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Info className="size-4" />
            About this release
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            ExamForge is a cloud-synced examination platform. Accounts, tests, answers, and results
            live in Supabase Postgres, including shared username test discovery and Daily Quiz.
          </p>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">React + TypeScript</Badge>
            <Badge variant="outline">Supabase Postgres</Badge>
            <Badge variant="outline">Cloud sync</Badge>
            <Badge variant="outline">No telemetry</Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
