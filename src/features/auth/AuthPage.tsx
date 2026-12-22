import { useEffect, useState, type FormEvent } from 'react';
import { BookOpenCheck, LockKeyhole, Plus, UserRound } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useServices } from '@/app/ServicesProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { createProfileSchema, loginSchema, registerSchema } from '@/domain/auth';
import { errorMessage } from '@/domain/errors';
import type { User } from '@/domain/entities';
import {
  clearLastProfileId,
  readLastProfileId,
  writeLastProfileId,
  writeSession,
} from '@/lib/session';
import { useAuthStore } from '@/stores/auth';

type Mode = 'login' | 'register';

export function AuthPage({ mode }: { mode: Mode }) {
  const { auth } = useServices();
  const signIn = useAuthStore((state) => state.signIn);
  const navigate = useNavigate();
  const location = useLocation();
  const [lastProfile, setLastProfile] = useState<User | null>(null);
  const [loadingLast, setLoadingLast] = useState(mode === 'login');
  const [selected, setSelected] = useState<User | null>(null);
  const [pin, setPin] = useState('');
  const [username, setUsername] = useState('');
  const [profilePin, setProfilePin] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showLegacy, setShowLegacy] = useState(mode === 'register');
  const [createQuick, setCreateQuick] = useState(false);

  const destination = (() => {
    const state = location.state as { from?: unknown } | null;
    return typeof state?.from === 'string' && state.from.startsWith('/') ? state.from : '/';
  })();

  useEffect(() => {
    if (mode !== 'login') return;
    let cancelled = false;
    (async () => {
      const lastId = readLastProfileId();
      if (!lastId) {
        if (!cancelled) {
          setLastProfile(null);
          setLoadingLast(false);
        }
        return;
      }
      try {
        const user = await auth.getUser(lastId);
        if (cancelled) return;
        if (user) {
          setLastProfile(user);
        } else {
          clearLastProfileId();
          setLastProfile(null);
        }
      } catch {
        if (!cancelled) setLastProfile(null);
      } finally {
        if (!cancelled) setLoadingLast(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [auth, mode]);

  function enter(user: User) {
    writeLastProfileId(user.id);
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
    const parsed = createProfileSchema.safeParse({ username, pin: profilePin });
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
      enter(await auth.login(parsed.data));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function continueWithProfile(profile: User) {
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
  }

  const showLoading = mode === 'login' && loadingLast;
  const showLastProfile =
    mode === 'login' && !loadingLast && !showLegacy && !createQuick && !selected && lastProfile !== null;
  const showCreateQuick =
    mode === 'login' &&
    !loadingLast &&
    !showLegacy &&
    !selected &&
    (createQuick || lastProfile === null);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <BookOpenCheck className="size-6" />
          </div>
          <div>
            <p className="text-lg font-semibold">ExamForge</p>
            <p className="text-xs text-muted-foreground">Cloud-synced exam platform</p>
          </div>
        </div>

        {showLoading ? (
          <Card>
            <CardContent className="flex items-center justify-center gap-3 p-8 text-sm text-muted-foreground">
              <Spinner />
              <span>Checking your last profile...</span>
            </CardContent>
          </Card>
        ) : showLastProfile && lastProfile ? (
          <Card>
            <CardHeader>
              <CardTitle>Welcome back</CardTitle>
              <CardDescription>
                Continue with your last profile, or create another profile.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                key={lastProfile.id}
                type="button"
                variant="outline"
                className="h-auto w-full justify-start gap-3 p-3"
                onClick={() => continueWithProfile(lastProfile)}
              >
                <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                  {lastProfile.initials}
                </span>
                <span className="text-left">
                  <span className="block font-medium">{lastProfile.username}</span>
                  <span className="block text-xs text-muted-foreground">
                    {!lastProfile.passwordless
                      ? 'Password account'
                      : lastProfile.hasPin
                        ? 'PIN required'
                        : 'Quick sign-in'}
                  </span>
                </span>
              </Button>
              {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
              <Button type="button" className="w-full" onClick={() => setCreateQuick(true)}>
                <Plus /> Create a profile
              </Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => setShowLegacy(true)}>
                Sign in with a password account
              </Button>
            </CardContent>
          </Card>
        ) : showCreateQuick ? (
          <Card>
            <CardHeader>
              <CardTitle>Create a profile</CardTitle>
              <CardDescription>Your username is public for test discovery. A PIN is optional.</CardDescription>
            </CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={createProfile} noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="profile-username">Profile name</Label>
                  <Input id="profile-username" value={username} onChange={(e) => setUsername(e.target.value)} minLength={3} maxLength={30} required autoFocus />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="profile-pin">PIN <span className="text-muted-foreground">(optional, 4-8 digits)</span></Label>
                  <Input id="profile-pin" type="password" inputMode="numeric" value={profilePin} onChange={(e) => setProfilePin(e.target.value)} maxLength={8} />
                </div>
                {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
                <Button className="w-full" disabled={busy}>{busy ? <Spinner /> : <UserRound />} Create profile</Button>
                {lastProfile ? (
                  <Button type="button" variant="ghost" className="w-full" onClick={() => { setCreateQuick(false); setError(null); }}>Back</Button>
                ) : null}
                <Button type="button" variant="ghost" className="w-full" onClick={() => { setShowLegacy(true); setError(null); }}>
                  Sign in with a password account
                </Button>
              </form>
              <p className="mt-4 text-center text-sm text-muted-foreground">
                Need a password account?{' '}
                <Link className="text-primary underline" to="/register">Register</Link>
              </p>
            </CardContent>
          </Card>
        ) : selected && mode === 'login' ? (
          <Card>
            <CardHeader>
              <CardTitle>Unlock {selected.username}</CardTitle>
              <CardDescription>Enter the optional PIN for this profile.</CardDescription>
            </CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={unlock}>
                <div className="space-y-1.5">
                  <Label htmlFor="profile-unlock-pin">PIN</Label>
                  <Input id="profile-unlock-pin" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} maxLength={8} autoFocus required={selected.hasPin} />
                </div>
                {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
                <Button className="w-full" disabled={busy}>{busy ? <Spinner /> : <LockKeyhole />} Continue</Button>
                <Button type="button" variant="ghost" className="w-full" onClick={() => { setSelected(null); setError(null); }}>Back</Button>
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
              {mode === 'login' ? <Button variant="ghost" className="mt-3 w-full" onClick={() => setShowLegacy(false)}>Back</Button> : null}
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
