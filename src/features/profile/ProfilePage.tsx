import { Link } from 'react-router-dom';
import { Calendar, Mail, Settings, ShieldCheck, Target, Trophy, UserRound } from 'lucide-react';
import { useServices } from '@/app/ServicesProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorPanel, PageHeader, StatCard } from '@/components/ui/feedback';
import { PageLoading } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAsync } from '@/hooks/useAsync';
import { formatDate, formatPercent, initials } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';

export function ProfilePage() {
  const user = useCurrentUser();
  const { analytics, auth } = useServices();
  const { state, reload } = useAsync(async () => {
    const [dashboard, users] = await Promise.all([
      analytics.dashboard(user.id),
      user.role === 'admin' ? auth.listUsers() : Promise.resolve([]),
    ]);
    return { dashboard, users };
  }, [user.id, user.role]);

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
                {initials(user.username)}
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
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Completed attempts" value={state.data.dashboard.completedCount} icon={Target} />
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
              label="Available tests"
              value={state.data.dashboard.testCount}
              icon={UserRound}
            />
          </div>

          {user.role === 'admin' ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Local accounts on this device</CardTitle>
                <CardDescription>
                  Administrators can see which local accounts exist. Passwords and password hashes
                  are never displayed.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Username</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Created</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {state.data.users.map((account) => (
                      <TableRow key={account.id}>
                        <TableCell className="font-medium">
                          {account.username}
                          {account.id === user.id ? (
                            <Badge variant="outline" className="ml-2">
                              You
                            </Badge>
                          ) : null}
                        </TableCell>
                        <TableCell>{account.email}</TableCell>
                        <TableCell>
                          <Badge variant={account.role === 'admin' ? 'warning' : 'secondary'}>
                            {account.role}
                          </Badge>
                        </TableCell>
                        <TableCell>{formatDate(account.createdAt)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
