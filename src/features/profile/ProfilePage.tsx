import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Calendar,
  CheckCircle2,
  Lock,
  Mail,
  Settings,
  ShieldCheck,
  Target,
  Trash2,
  Trophy,
  UserRound,
} from 'lucide-react';
import { toast } from 'sonner';
import { useServices } from '@/app/ServicesProvider';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorPanel, PageHeader, StatCard } from '@/components/ui/feedback';
import { Input, Label } from '@/components/ui/input';
import { PageLoading, Spinner } from '@/components/ui/spinner';
import { errorMessage } from '@/domain/errors';
import { useAsync } from '@/hooks/useAsync';
import { formatDate, formatPercent } from '@/lib/format';
import { useCurrentUser, useAuthStore } from '@/stores/auth';

export function ProfilePage() {
  const user = useCurrentUser();
  const { analytics, auth, cloudSync } = useServices();
  const navigate = useNavigate();
  const signOut = useAuthStore((state) => state.signOut);
  const { state, reload } = useAsync(async () => {
    return { dashboard: await analytics.dashboard(user.id) };
  }, [user.id]);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changing, setChanging] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleDeleteProfile() {
    setDeleting(true);
    try {
      const removed = await auth.deleteProfile(user.id);
      try {
        await cloudSync.deleteProfileSnapshot(removed.username);
      } catch {
        // The cloud copy may already be gone or this device may be offline.
      }
      toast.success('Profile deleted.');
      signOut();
      navigate('/login', { replace: true });
    } catch (error) {
      toast.error(errorMessage(error));
      setDeleting(false);
    }
  }

  async function handlePin(savePin: string | null) {
    setPinBusy(true);
    try {
      await auth.setPin(user.id, savePin);
      setPin('');
      toast.success(savePin ? 'Profile PIN updated' : 'Profile PIN removed');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setPinBusy(false);
    }
  }

  async function handlePasswordChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);
    setChanging(true);
    try {
      await auth.changePassword(user.id, { currentPassword, newPassword, confirmPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password changed. Use the new password next time you sign in.');
    } catch (error) {
      setPasswordError(errorMessage(error));
    } finally {
      setChanging(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile"
        description="Your local account details and a summary of your activity on this device."
        actions={
          <Button variant="outline" asChild>
            <Link to="/settings">
              <Settings />
              Settings
            </Link>
          </Button>
        }
      />

      {state.status === 'loading' ? <PageLoading label="Loading profile…" /> : null}
      {state.status === 'error' ? <ErrorPanel message={state.message} onRetry={reload} /> : null}

      {state.status === 'success' ? (
        <>
          <Card>
            <CardContent className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
              <div className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-xl font-semibold text-primary">
                {user.initials}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-semibold">{user.username}</h2>
                  <Badge variant={user.role === 'admin' ? 'warning' : 'secondary'}>
                    <ShieldCheck className="size-3" />
                    {user.role}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
                   <span className="flex items-center gap-1.5">
                    <Mail className="size-3.5" />
                    {user.email}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Calendar className="size-3.5" />
                    Account created {formatDate(user.createdAt)}
                  </span>
                  <span className="font-mono text-xs">ID {user.profileCode}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {user.passwordless ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Optional profile PIN</CardTitle>
                <CardDescription>
                  PINs protect quick profile switching on this device. Only a salted hash is stored.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="profile-pin">New PIN (4–8 digits)</Label>
                  <Input
                    id="profile-pin"
                    type="password"
                    inputMode="numeric"
                    value={pin}
                    onChange={(event) => setPin(event.target.value)}
                    maxLength={8}
                    placeholder={user.hasPin ? 'Enter a new PIN' : 'Leave blank for no PIN'}
                  />
                </div>
                <Button
                  type="button"
                  disabled={pinBusy || !pin}
                  onClick={() => void handlePin(pin)}
                >
                  {pinBusy ? <Spinner /> : <Lock />}
                  Set PIN
                </Button>
                {user.hasPin ? (
                  <Button type="button" variant="outline" disabled={pinBusy} onClick={() => void handlePin(null)}>
                    Remove PIN
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              label="Tests completed"
              value={state.data.dashboard.completedTestCount}
              icon={CheckCircle2}
            />
            <StatCard
              label="Total attempts"
              value={state.data.dashboard.attemptCount}
              icon={Target}
            />
            <StatCard
              label="Average score"
              value={formatPercent(state.data.dashboard.averagePercentage)}
              icon={Trophy}
            />
            <StatCard
              label="Highest score"
              value={formatPercent(state.data.dashboard.highestPercentage)}
              icon={Trophy}
            />
            <StatCard
              label="Answer accuracy"
              value={formatPercent(state.data.dashboard.accuracy)}
              icon={CheckCircle2}
            />
            <StatCard
              label="Available tests"
              value={state.data.dashboard.testCount}
              icon={UserRound}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Lock className="size-4" />
                Change password
              </CardTitle>
              <CardDescription>
                Passwords are stored only as a salted PBKDF2-HMAC-SHA256 hash. Changing the
                password does not affect existing attempts or results.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form className="grid gap-4 md:grid-cols-3" onSubmit={handlePasswordChange} noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="current-password">Current password</Label>
                  <Input
                    id="current-password"
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="new-password">New password</Label>
                  <Input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    minLength={8}
                    maxLength={128}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="confirm-new-password">Confirm new password</Label>
                  <Input
                    id="confirm-new-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    required
                  />
                </div>
                {passwordError ? (
                  <p role="alert" className="text-sm text-destructive md:col-span-3">
                    {passwordError}
                  </p>
                ) : null}
                <div className="md:col-span-3">
                  <Button type="submit" disabled={changing}>
                    {changing ? <Spinner /> : <Lock />}
                    Update password
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card className="border-destructive/40">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base text-destructive">
                <Trash2 className="size-4" />
                Delete profile
              </CardTitle>
              <CardDescription>
                Removes this profile and its cloud copy, then signs you out. Past results stay in
                the device's protected history but are no longer reachable from a profile.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" disabled={deleting}>
                    {deleting ? <Spinner /> : <Trash2 />}
                    Delete profile
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete {user.username}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This cannot be undone. The profile is removed from this device and the cloud
                      snapshot is deleted. You will be signed out immediately.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={() => void handleDeleteProfile()}>
                      Delete profile
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
