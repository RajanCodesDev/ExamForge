import { useEffect, useState, type FormEvent } from 'react';
import { BookOpenCheck, CloudDownload, LockKeyhole, Plus, UserRound } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useServices } from '@/app/ServicesProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { createProfileSchema, loginSchema, registerSchema } from '@/domain/auth';
import { errorMessage } from '@/domain/errors';
import type { User } from '@/domain/entities';
import { writeSession } from '@/lib/session';
import { useAuthStore } from '@/stores/auth';

type Mode = 'login' | 'register';

export function AuthPage({ mode }: { mode: Mode }) {
  const { auth, cloudSync, driver } = useServices();
  const signIn = useAuthStore((state) => state.signIn);
  const navigate = useNavigate();
  const location = useLocation();
  const [profiles, setProfiles] = useState<User[]>([]);
  const [selected, setSelected] = useState<User | null>(null);
  const [pin, setPin] = useState('');
  const [username, setUsername] = useState('');
  const [initials, setInitials] = useState('');
  const [profilePin, setProfilePin] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showLegacy, setShowLegacy] = useState(mode === 'register');
  const [createQuick, setCreateQuick] = useState(false);
  const [cloudUsername, setCloudUsername] = useState('');
  const [cloudMessage, setCloudMessage] = useState<string | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);

  const destination = (() => {
    const state = location.state as { from?: unknown } | null;
    return typeof state?.from === 'string' && state.from.startsWith('/') ? state.from : '/';
  })();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let list: User[] = [];
      try {
        list = await auth.listProfiles();
      } catch {
        list = [];
      }
      if (cloudSync.isConfigured() && driver.restoreDatabase) {
        let restored = false;
        for (const profile of list) {
          try {
            const outcome = await cloudSync.pullProfileSnapshot(profile.username, driver);
            if (outcome === 'restored') restored = true;
          } catch {
            // Offline or backend unavailable: keep using the local copy.
          }
          if (cancelled) return;
        }
        if (restored) {
          try {
            list = await auth.listProfiles();
          } catch {
            // Keep the pre-restore list if re-reading fails.
          }
        }
      }
      if (!cancelled) setProfiles(list);
    })();
    return () => {
      cancelled = true;
    };
  }, [auth, cloudSync, driver]);

  function enter(user: User) {
    writeSession({ userId: user.id });
    signIn(user);
    navigate(destination, { replace: true });
  }

  async function unlock(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setError(null);
    setBusy(true);
    try {
      enter(await auth.unlock(selected.id, pin || undefined));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function createProfile(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const parsed = createProfileSchema.safeParse({ username, initials, pin: profilePin });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the profile details');
      return;
    }
    setBusy(true);
    try {
      enter(await auth.createProfile(parsed.data));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function legacyLogin(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (mode === 'register') {
      const parsed = registerSchema.safeParse({ username: identifier, email, password, confirmPassword });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Check the credentials');
        return;
      }
      setBusy(true);
      try {
        enter(await auth.register(parsed.data));
      } catch (caught) {
        setError(errorMessage(caught));
      } finally {
        setBusy(false);
      }
      return;
    }
    const parsed = loginSchema.safeParse({ identifier, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the credentials');
      return;
    }
    setBusy(true);
    try {
      if (cloudSync.isConfigured()) {
        try {
          await cloudSync.pullProfileSnapshot(parsed.data.identifier, driver);
        } catch {
          // Offline or no cloud copy: fall through to the local login attempt.
        }
      }
      enter(await auth.login(parsed.data));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function loadFromCloud(event: FormEvent) {
    event.preventDefault();
    const name = cloudUsername.trim();
    if (!name) return;
    setError(null);
    setCloudMessage(null);
    setCloudBusy(true);
    try {
      const outcome = await cloudSync.pullProfileSnapshot(name, driver);
      if (outcome === 'missing') {
        setError(`No cloud profile found for “${name}”.`);
        return;
      }
      const list = await auth.listProfiles();
      setProfiles(list);
      if (outcome === 'up_to_date') {
        setCloudMessage('This device already has the latest copy of that profile.');
        return;
      }
      setCloudUsername('');
      setCloudMessage('Profile loaded from the cloud. Choose it below to continue.');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCloudBusy(false);
    }
  }

  const showPicker = mode === 'login' && !showLegacy && !createQuick && !selected;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <BookOpenCheck className="size-6" />
          </div>
          <div>
            <p className="text-lg font-semibold">ExamForge</p>
            <p className="text-xs text-muted-foreground">Offline exam platform</p>
          </div>
        </div>

        {showPicker ? (
          <Card>
            <CardHeader>
              <CardTitle>Choose a local profile</CardTitle>
              <CardDescription>
                Select a profile to continue. Profiles keep attempts and analytics separate.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {profiles.map((profile) => (
                <Button
                  key={profile.id}
                  type="button"
                  variant="outline"
                  className="h-auto w-full justify-start gap-3 p-3"
                  onClick={() => {
                    setError(null);
                    if (!profile.passwordless) {
                      setIdentifier(profile.username);
                      setShowLegacy(true);
                      return;
                    }
                    if (!profile.hasPin) {
                      setBusy(true);
                      void auth
                        .unlock(profile.id)
                        .then(enter)
                        .catch((caught: unknown) => setError(errorMessage(caught)))
                        .finally(() => setBusy(false));
                      return;
                    }
                    setSelected(profile);
                    setPin('');
                  }}
                >
                  <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                    {profile.initials}
                  </span>
                  <span className="text-left">
                    <span className="block font-medium">{profile.username}</span>
                    <span className="block text-xs text-muted-foreground">
                      {!profile.passwordless
                        ? 'Password account'
                        : profile.hasPin
                          ? 'PIN required'
                          : 'Quick sign-in'}
                    </span>
                  </span>
                </Button>
              ))}
              {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
              {cloudMessage ? <p className="text-sm text-muted-foreground">{cloudMessage}</p> : null}
              {cloudSync.isConfigured() ? (
                <form className="space-y-2 rounded-lg border p-3" onSubmit={loadFromCloud}>
                  <Label htmlFor="cloud-username">Open a profile from another device</Label>
                  <div className="flex gap-2">
                    <Input
                      id="cloud-username"
                      value={cloudUsername}
                      onChange={(event) => setCloudUsername(event.target.value)}
                      placeholder="Username"
                    />
                    <Button type="submit" variant="outline" disabled={cloudBusy || !cloudUsername.trim()}>
                      {cloudBusy ? <Spinner /> : <CloudDownload />}
                      Load
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Downloads the latest cloud copy of that profile. It replaces this device's local
                    database with that cloud snapshot.
                  </p>
                </form>
              ) : null}
              <Button type="button" className="w-full" onClick={() => setCreateQuick(true)}>
                <Plus /> Create a profile
              </Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => setShowLegacy(true)}>
                Sign in with a password account
              </Button>
            </CardContent>
          </Card>
        ) : createQuick ? (
          <Card>
            <CardHeader>
              <CardTitle>Create a local profile</CardTitle>
              <CardDescription>Name and initials are visible only on this device. A PIN is optional.</CardDescription>
            </CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={createProfile} noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="profile-username">Profile name</Label>
                  <Input id="profile-username" value={username} onChange={(e) => setUsername(e.target.value)} minLength={3} maxLength={30} required autoFocus />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="profile-initials">Initials <span className="text-muted-foreground">(optional)</span></Label>
                  <Input id="profile-initials" value={initials} onChange={(e) => setInitials(e.target.value)} maxLength={3} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="profile-pin">PIN <span className="text-muted-foreground">(optional, 4–8 digits)</span></Label>
                  <Input id="profile-pin" type="password" inputMode="numeric" value={profilePin} onChange={(e) => setProfilePin(e.target.value)} maxLength={8} />
                </div>
                {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
                <Button className="w-full" disabled={busy}>{busy ? <Spinner /> : <UserRound />} Create profile</Button>
                <Button type="button" variant="ghost" className="w-full" onClick={() => { setCreateQuick(false); setError(null); }}>Back</Button>
              </form>
            </CardContent>
          </Card>
        ) : selected && mode === 'login' ? (
          <Card>
            <CardHeader>
              <CardTitle>Unlock {selected.username}</CardTitle>
              <CardDescription>Enter the optional PIN for this local profile.</CardDescription>
            </CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={unlock}>
                <div className="space-y-1.5">
                  <Label htmlFor="profile-unlock-pin">PIN</Label>
                  <Input id="profile-unlock-pin" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} maxLength={8} autoFocus required={selected.hasPin} />
                </div>
                {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
                <Button className="w-full" disabled={busy}>{busy ? <Spinner /> : <LockKeyhole />} Continue</Button>
                <Button type="button" variant="ghost" className="w-full" onClick={() => { setSelected(null); setError(null); }}>Choose another profile</Button>
              </form>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>{mode === 'register' ? 'Create password account' : 'Sign in'}</CardTitle>
              <CardDescription>Password accounts remain supported for existing users.</CardDescription>
            </CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={legacyLogin} noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="identifier">{mode === 'register' ? 'Username' : 'Username or email'}</Label>
                  <Input id="identifier" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required autoFocus />
                </div>
                {mode === 'register' ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="email">Email</Label>
                    <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                  </div>
                ) : null}
                <div className="space-y-1.5">
                  <Label htmlFor="password">Password</Label>
                  <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                </div>
                {mode === 'register' ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="confirm-password">Confirm password</Label>
                    <Input id="confirm-password" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
                  </div>
                ) : null}
                {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
                <Button className="w-full" disabled={busy}>{busy ? <Spinner /> : <LockKeyhole />} {mode === 'register' ? 'Create account' : 'Sign in'}</Button>
              </form>
              {mode === 'login' ? <Button variant="ghost" className="mt-3 w-full" onClick={() => setShowLegacy(false)}>Back to profiles</Button> : null}
              <p className="mt-4 text-center text-sm text-muted-foreground">
                {mode === 'login' ? 'Need a password account?' : 'Already registered?'}{' '}
                <Link className="text-primary underline" to={mode === 'login' ? '/register' : '/login'}>
                  {mode === 'login' ? 'Register' : 'Sign in'}
                </Link>
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
