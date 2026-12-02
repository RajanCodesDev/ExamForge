import { useEffect } from 'react';
import { BookOpenCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { loginSchema, passwordStrength, registerSchema } from '@/domain/auth';
import { errorMessage } from '@/domain/errors';
import { useServices } from '@/app/ServicesProvider';
import { writeSession } from '@/lib/session';
import { useAuthStore } from '@/stores/auth';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@/lib/cn';

type Mode = 'login' | 'register';

export function AuthPage({ mode }: { mode: Mode }) {
  const { auth } = useServices();
  const signIn = useAuthStore((state) => state.signIn);
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hasUsers, setHasUsers] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    auth
      .hasUsers()
      .then((value) => {
        if (!cancelled) setHasUsers(value);
      })
      .catch(() => {
        if (!cancelled) setHasUsers(true);
      });
    return () => {
      cancelled = true;
    };
  }, [auth]);

  const isRegister = mode === 'register';

  const destination = (() => {
    const state = location.state as { from?: unknown } | null;
    return typeof state?.from === 'string' && state.from.startsWith('/') ? state.from : '/';
  })();

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (isRegister) {
      const parsed = registerSchema.safeParse({
        username,
        email,
        password,
        confirmPassword,
      });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Check the form and try again');
        return;
      }
    } else {
      const parsed = loginSchema.safeParse({ identifier, password });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Check the form and try again');
        return;
      }
    }

    setBusy(true);
    try {
      const user = isRegister
        ? await auth.register({ username, email, password, confirmPassword })
        : await auth.login({ identifier, password });
      writeSession({ userId: user.id });
      signIn(user);
      navigate(destination, { replace: true });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const strength = passwordStrength(password);

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-slate-950 text-slate-50 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          className="absolute inset-0 opacity-60"
          style={{
            background:
              'radial-gradient(ellipse at 20% 10%, rgba(56,189,248,0.28), transparent 55%), radial-gradient(ellipse at 80% 80%, rgba(52,211,153,0.18), transparent 55%)',
          }}
          aria-hidden="true"
        />
        <div className="relative flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-sky-400 text-slate-950">
            <BookOpenCheck className="size-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-lg font-semibold">ExamForge</p>
            <p className="text-xs text-slate-400">Offline objective examination platform</p>
          </div>
        </div>
        <div className="relative max-w-lg space-y-6">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight">
            Timed practice that survives refreshes, restarts, and interruptions.
          </h1>
          <p className="text-sm leading-6 text-slate-300">
            Import versioned tests, attempt them against a persisted deadline, and review
            every answer from the exact snapshot used for scoring. All data stays on this
            device.
          </p>
          <ul className="grid gap-3 text-sm text-slate-300">
            <li className="rounded-lg border border-white/10 bg-white/5 px-4 py-3">
              Six question types with Markdown, maths, tables, code, and Hindi support.
            </li>
            <li className="rounded-lg border border-white/10 bg-white/5 px-4 py-3">
              Immediate answer autosave and crash-safe recovery based on stored deadlines.
            </li>
            <li className="rounded-lg border border-white/10 bg-white/5 px-4 py-3">
              Local analytics, attempt history, and rankings that never claim to be global.
            </li>
          </ul>
        </div>
        <p className="relative text-xs text-slate-500">
          No account data or attempts leave your device in this release.
        </p>
      </div>

      <div className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center gap-3 lg:hidden">
            <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <BookOpenCheck className="size-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-semibold">ExamForge</p>
              <p className="text-xs text-muted-foreground">Offline exam platform</p>
            </div>
          </div>

          <div className="space-y-1">
            <h2 className="text-2xl font-semibold tracking-tight">
              {isRegister ? 'Create your local account' : 'Welcome back'}
            </h2>
            <p className="text-sm text-muted-foreground">
              {isRegister
                ? hasUsers === false
                  ? 'This first account becomes the device administrator.'
                  : 'Accounts are stored only on this device.'
                : 'Sign in with the local account on this device.'}
            </p>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {isRegister ? 'Register' : 'Sign in'}
              </CardTitle>
              <CardDescription>
                {isRegister
                  ? 'Use at least 8 characters for your password.'
                  : 'Credentials are verified against the local SQLite database.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={handleSubmit} noValidate>
                {isRegister ? (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="username">Username</Label>
                      <Input
                        id="username"
                        name="username"
                        autoComplete="username"
                        value={username}
                        onChange={(event) => setUsername(event.target.value)}
                        placeholder="e.g. shivendra"
                        required
                        minLength={3}
                        maxLength={30}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="email">Email</Label>
                      <Input
                        id="email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="you@example.com"
                        required
                      />
                    </div>
                  </>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="identifier">Username or email</Label>
                    <Input
                      id="identifier"
                      name="identifier"
                      autoComplete="username"
                      value={identifier}
                      onChange={(event) => setIdentifier(event.target.value)}
                      placeholder="Your username or email"
                      required
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={isRegister ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      className="pr-20"
                      required
                      minLength={8}
                      maxLength={128}
                    />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-2 my-auto h-7 rounded px-2 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
                      onClick={() => setShowPassword((value) => !value)}
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  {isRegister && password.length > 0 ? (
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all',
                            strength.score <= 2
                              ? 'bg-destructive'
                              : strength.score === 3
                                ? 'bg-warning'
                                : 'bg-success',
                          )}
                          style={{ width: `${Math.max(20, (strength.score / 5) * 100)}%` }}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground">{strength.label}</span>
                    </div>
                  ) : null}
                </div>

                {isRegister ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="confirmPassword">Confirm password</Label>
                    <Input
                      id="confirmPassword"
                      name="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      required
                    />
                  </div>
                ) : null}

                {error ? (
                  <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {error}
                  </p>
                ) : null}

                <Button type="submit" className="w-full" disabled={busy}>
                  {busy ? <Spinner /> : null}
                  {isRegister ? 'Create account' : 'Sign in'}
                </Button>
              </form>

              <p className="mt-4 text-center text-sm text-muted-foreground">
                {isRegister ? 'Already registered?' : 'New to this device?'}{' '}
                <Link
                  to={isRegister ? '/login' : '/register'}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  {isRegister ? 'Sign in' : 'Create an account'}
                </Link>
              </p>
            </CardContent>
          </Card>

          <p className="text-center text-xs text-muted-foreground">
            Passwords are hashed with PBKDF2-HMAC-SHA256 and never stored or logged in plain text.
          </p>
        </div>
      </div>
    </div>
  );
}
