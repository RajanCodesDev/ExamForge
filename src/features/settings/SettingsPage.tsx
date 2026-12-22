import { useState, type ChangeEvent } from 'react';
import { Check, Database, Download, Info, Monitor, Moon, RefreshCw, Sun, Target } from 'lucide-react';
import { toast } from 'sonner';
import { useServices } from '@/app/ServicesProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/feedback';
import { Separator } from '@/components/ui/separator';
import { Spinner } from '@/components/ui/spinner';
import type { TargetPaper } from '@/domain/auth';
import { errorMessage } from '@/domain/errors';
import { detectRuntime } from '@/platform/createDriver';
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
  const { auth, backup, cloudSync, driver, schemaVersion } = useServices();
  const updateUser = useAuthStore((state) => state.updateUser);
  const mode = useThemeStore((state) => state.mode);
  const setMode = useThemeStore((state) => state.setMode);
  const [paper, setPaper] = useState<TargetPaper | null>(user.targetPaper);
  const [savingPaper, setSavingPaper] = useState(false);
  const [paperError, setPaperError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  async function savePaper() {
    if (!paper) return;
    setSavingPaper(true);
    setPaperError(null);
    try {
      const updated = await auth.setTargetPaper(user.id, paper);
      updateUser(updated);
      void cloudSync.pushProfileSnapshot(updated.username, driver).catch(() => undefined);
      toast.success(`Target paper saved as ${updated.targetPaper}.`);
    } catch (error) {
      const message = errorMessage(error);
      setPaperError(message);
      toast.error(message);
    } finally {
      setSavingPaper(false);
    }
  }

  async function exportBackup() {
    setExporting(true);
    try {
      const result = await backup.exportDatabase();
      setLastBackup(result.location ?? result.fileName);
      toast.success(
        result.method === 'electron'
          ? `Backup saved to ${result.location}`
          : result.method === 'share'
            ? 'Logical backup created. Choose where to save it.'
            : 'Backup download started',
      );
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setExporting(false);
    }
  }

  async function createSnapshot() {
    try {
      const result = await backup.createSnapshot('post-operation');
      setLastBackup(result.location ?? result.fileName);
      toast.success('A recovery snapshot was saved on this device.');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function restoreBackup() {
    setRestoring(true);
    try {
      const result = await backup.restoreDatabase();
      if (result.restored) {
        toast.success('Backup restored. ExamForge will restart now.');
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setRestoring(false);
    }
  }

  async function restoreSelectedFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setRestoring(true);
    try {
      const result = await backup.restoreBytes(new Uint8Array(await file.arrayBuffer()));
      toast.success('Backup restored. Reloading ExamForge.');
      if (result.requiresReload) window.location.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Target paper, appearance, AI generation, database export, and environment details."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="size-4" />
            Target paper
          </CardTitle>
          <CardDescription>
            Daily Quiz shows the ASRB paper for this choice: 15 General Knowledge and 15
            English questions. You can change this paper anytime here.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <PaperChoiceGroup
            name="settings-target-paper"
            value={paper}
            onChange={(value) => {
              setPaper(value);
              setPaperError(null);
            }}
            disabled={savingPaper}
          />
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
              disabled={savingPaper || !paper || paper === user.targetPaper}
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
            <Database className="size-4" />
            Database, sync, and backup
          </CardTitle>
          <CardDescription>
            Tests, attempts, results, and profiles live in a SQLite database and sync to the
            cloud through profile snapshots.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Schema version</dt>
              <dd className="font-medium">{schemaVersion}</dd>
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
          <Separator />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium">Export a database backup</p>
              <p className="text-xs text-muted-foreground">
                Exports the full database as a portable backup archive. Desktop saves a file; web
                downloads it; Android shares it through the system sheet.
              </p>
              {lastBackup ? (
                <p className="mt-1 break-all text-xs text-muted-foreground">Last export: {lastBackup}</p>
              ) : null}
            </div>
             <div className="flex flex-wrap gap-2">
               <Button variant="outline" onClick={() => void exportBackup()} disabled={exporting}>
                 {exporting ? <Spinner /> : <Download />}
                 Export backup
               </Button>
               <Button variant="outline" onClick={() => void createSnapshot()}>
                 <Database />
                 Snapshot now
               </Button>
               {detectRuntime() === 'electron' ? (
                 <Button variant="outline" onClick={() => void restoreBackup()} disabled={restoring}>
                   {restoring ? <Spinner /> : <RefreshCw />}
                   Restore backup
                 </Button>
               ) : (
                 <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-accent">
                   {restoring ? <Spinner /> : <RefreshCw />}
                   Restore backup
                   <input
                     type="file"
                     accept=".db,.sqlite,.json,application/json,application/vnd.sqlite3"
                     className="sr-only"
                     disabled={restoring}
                     onChange={(event) => void restoreSelectedFile(event)}
                   />
                 </label>
               )}
             </div>
          </div>
           <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-muted-foreground">
             Automatic snapshots run every 15 minutes while the app is open. Windows stores them in
             <code className="mx-1">Documents\ExamForge\Backups</code>; Android keeps app-private
             snapshots until you explicitly export through the system share sheet. Always keep a
             user-controlled copy before uninstalling Android or clearing browser data. Windows
             restore creates a recovery snapshot and restarts the app.
          </div>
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
            are stored locally and profile snapshots sync through the embedded cloud database for
            cross-device access and username test discovery.
          </p>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">React + TypeScript</Badge>
            <Badge variant="outline">SQLite</Badge>
            <Badge variant="outline">Cloud sync</Badge>
            <Badge variant="outline">No telemetry</Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
