import { useEffect, useState, type ChangeEvent } from 'react';
import { Cloud, Database, Download, Info, LogIn, LogOut, Monitor, Moon, RefreshCw, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { useServices } from '@/app/ServicesProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/feedback';
import { Separator } from '@/components/ui/separator';
import { Spinner } from '@/components/ui/spinner';
import { errorMessage } from '@/domain/errors';
import { detectRuntime } from '@/platform/createDriver';
import { useThemeStore, type ThemeMode } from '@/stores/theme';
import { cn } from '@/lib/cn';
import { AiProviderCard } from '@/features/ai/AiProviderCard';

const themeOptions: { value: ThemeMode; label: string; description: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', description: 'Always use the light palette.', icon: Sun },
  { value: 'dark', label: 'Dark', description: 'Always use the dark palette.', icon: Moon },
  { value: 'system', label: 'System', description: 'Follow this device appearance.', icon: Monitor },
];

export function SettingsPage() {
  const { backup, cloudSync, driver, schemaVersion } = useServices();
  const mode = useThemeStore((state) => state.mode);
  const setMode = useThemeStore((state) => state.setMode);
  const [exporting, setExporting] = useState(false);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [cloudUrl, setCloudUrl] = useState(cloudSync.getConfig()?.url ?? '');
  const [cloudKey, setCloudKey] = useState(cloudSync.getConfig()?.anonKey ?? '');
  const [cloudEmail, setCloudEmail] = useState('');
  const [cloudPassword, setCloudPassword] = useState('');
  const [cloudUser, setCloudUser] = useState<string | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<string | null>(null);

  useEffect(() => {
    void cloudSync.getSession().then((user) => setCloudUser(user?.email ?? null)).catch(() => setCloudUser(null));
  }, [cloudSync]);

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

  async function saveCloudConfig() {
    cloudSync.setConfig(cloudUrl, cloudKey);
    setCloudStatus(cloudSync.isConfigured() ? 'Cloud sync configured.' : 'Cloud sync cleared.');
    toast.success(cloudSync.isConfigured() ? 'Cloud sync configured.' : 'Cloud sync cleared.');
  }

  async function cloudSignIn() {
    setCloudBusy(true);
    try {
      const user = await cloudSync.signIn(cloudEmail, cloudPassword);
      setCloudUser(user.email ?? cloudEmail);
      toast.success('Signed in to cloud sync.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setCloudBusy(false);
    }
  }

  async function cloudSignUp() {
    setCloudBusy(true);
    try {
      const user = await cloudSync.signUp(cloudEmail, cloudPassword);
      setCloudUser(user.email ?? cloudEmail);
      toast.success('Account created. Check your email if confirmation is required.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setCloudBusy(false);
    }
  }

  async function cloudSignOut() {
    setCloudBusy(true);
    try {
      await cloudSync.signOut();
      setCloudUser(null);
      toast.success('Signed out of cloud sync.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setCloudBusy(false);
    }
  }

  async function cloudSyncNow() {
    const user = await cloudSync.getSession();
    if (!user) {
      toast.error('Sign in to cloud sync first.');
      return;
    }
    setCloudBusy(true);
    try {
      const result = await cloudSync.syncNow(driver, user.id);
      setCloudStatus(`Last sync: ${result.direction}`);
      toast.success(`Cloud sync complete (${result.direction}).`);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setCloudBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Appearance, AI generation, local data export, and environment details."
      />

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
            Local database and backup
          </CardTitle>
          <CardDescription>
            Tests, attempts, results, and accounts live in a SQLite database on this device.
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
                Desktop and web export a complete SQLite copy. Android exports a portable JSON
                snapshot through the system share sheet because the native plugin cannot produce a
                consistent binary copy.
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
            <Cloud className="size-4" />
            Cloud sync (Supabase)
          </CardTitle>
          <CardDescription>
            Store a global copy of this device's database in Supabase so other browsers/devices can
            pull it. Optional; leave blank to keep using local-only storage.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Supabase URL</label>
              <Input value={cloudUrl} onChange={(event) => setCloudUrl(event.target.value)} placeholder="https://xxx.supabase.co" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Anon key</label>
              <Input value={cloudKey} onChange={(event) => setCloudKey(event.target.value)} placeholder="eyJ..." />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void saveCloudConfig()}>
              {cloudSync.isConfigured() ? 'Update config' : 'Save config'}
            </Button>
            {cloudSync.isConfigured() ? (
              <span className="text-xs text-muted-foreground self-center">Configured</span>
            ) : null}
          </div>

          {cloudSync.isConfigured() ? (
            <>
              <Separator />
              <div className="space-y-3">
                <p className="text-sm font-medium">Account</p>
                {cloudUser ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{cloudUser}</Badge>
                    <Button variant="outline" size="sm" onClick={() => void cloudSignOut()} disabled={cloudBusy}>
                      {cloudBusy ? <Spinner /> : <LogOut />}
                      Sign out
                    </Button>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      type="email"
                      placeholder="Email"
                      value={cloudEmail}
                      onChange={(event) => setCloudEmail(event.target.value)}
                    />
                    <Input
                      type="password"
                      placeholder="Password"
                      value={cloudPassword}
                      onChange={(event) => setCloudPassword(event.target.value)}
                    />
                  </div>
                )}
                {!cloudUser ? (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => void cloudSignIn()} disabled={cloudBusy}>
                      {cloudBusy ? <Spinner /> : <LogIn />}
                      Sign in
                    </Button>
                    <Button variant="outline" onClick={() => void cloudSignUp()} disabled={cloudBusy}>
                      Create account
                    </Button>
                  </div>
                ) : null}
              </div>

              <Separator />
              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={() => void cloudSyncNow()} disabled={cloudBusy || !cloudUser}>
                  {cloudBusy ? <Spinner /> : <Cloud />}
                  Sync now
                </Button>
                {cloudStatus ? <span className="text-xs text-muted-foreground">{cloudStatus}</span> : null}
              </div>
              <p className="text-xs text-muted-foreground">
                Requires a Supabase project with a table <code>examforge_snapshots</code> (user_id uuid primary key,
                snapshot text, updated_at timestamptz) and row-level security for the signed-in user.
              </p>
            </>
          ) : null}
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
            ExamForge runs fully offline. Accounts, tests, answers, and results stay on this device
            in this release. The leaderboard is explicitly local.
          </p>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">React + TypeScript</Badge>
            <Badge variant="outline">SQLite</Badge>
            <Badge variant="outline">Offline-first</Badge>
            <Badge variant="outline">No telemetry</Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

