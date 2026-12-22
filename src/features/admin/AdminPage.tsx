import { useState, type FormEvent } from 'react';
import { Search, ShieldCheck, UserRound, Users } from 'lucide-react';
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
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorPanel, PageHeader } from '@/components/ui/feedback';
import { Input, Select } from '@/components/ui/input';
import { PageLoading, Spinner } from '@/components/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { AdminProfileSummary, UserRole } from '@/domain/entities';
import { errorMessage } from '@/domain/errors';
import { useAsync } from '@/hooks/useAsync';
import { formatDate } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';

interface RoleChangeTarget {
  profile: AdminProfileSummary;
  nextRole: UserRole;
}

export function AdminPage() {
  const user = useCurrentUser();
  const { admin } = useServices();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all');
  const [target, setTarget] = useState<RoleChangeTarget | null>(null);
  const [changing, setChanging] = useState(false);

  const { state, reload } = useAsync(
    () => admin.listProfiles(user.id, { search, role: roleFilter }),
    [user.id, search, roleFilter],
  );

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setSearch(searchInput.trim());
  }

  async function confirmRoleChange() {
    if (!target) return;
    setChanging(true);
    try {
      await admin.setRole(user.id, target.profile.id, target.nextRole);
      toast.success(
        target.nextRole === 'admin'
          ? `${target.profile.username} is now an admin.`
          : `${target.profile.username} is now a student.`,
      );
      setTarget(null);
      reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setChanging(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin"
        description="View profiles and manage admin access. The primary admin cannot be demoted."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-4" />
            Profiles
          </CardTitle>
          <CardDescription>
            Promote students to admin or demote other admins. Your own role and the primary admin
            are protected.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form className="flex flex-wrap gap-2" onSubmit={submitSearch}>
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search username or email"
                className="pl-9"
                aria-label="Search profiles"
              />
            </div>
            <Select
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value as UserRole | 'all')}
              aria-label="Filter by role"
            >
              <option value="all">All roles</option>
              <option value="admin">Admins</option>
              <option value="student">Students</option>
            </Select>
            <Button type="submit" variant="outline">
              <Search />
              Search
            </Button>
          </form>

          {state.status === 'loading' ? <PageLoading label="Loading profiles..." /> : null}
          {state.status === 'error' ? (
            <ErrorPanel message={state.message} onRetry={reload} />
          ) : null}
          {state.status === 'success' ? (
            state.data.items.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Showing {state.data.items.length} of {state.data.total} profile
                  {state.data.total === 1 ? '' : 's'}
                </p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Profile</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {state.data.items.map((profile) => {
                      const isSelf = profile.id === user.id;
                      const canPromote = profile.role === 'student';
                      const canDemote =
                        profile.role === 'admin' &&
                        !profile.isPrimaryAdmin &&
                        !isSelf;
                      return (
                        <TableRow key={profile.id}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                                {profile.username.slice(0, 2).toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-medium">{profile.username}</p>
                                <p className="truncate text-xs text-muted-foreground">
                                  {profile.email}
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1.5">
                              <Badge variant={profile.role === 'admin' ? 'default' : 'secondary'}>
                                {profile.role === 'admin' ? (
                                  <ShieldCheck className="size-3" />
                                ) : (
                                  <UserRound className="size-3" />
                                )}
                                {profile.role}
                              </Badge>
                              {profile.isPrimaryAdmin ? (
                                <Badge variant="outline">Primary admin</Badge>
                              ) : null}
                              {isSelf ? <Badge variant="outline">You</Badge> : null}
                            </div>
                          </TableCell>
                          <TableCell>
                            <span className="text-xs text-muted-foreground">
                              {profile.isPasswordless
                                ? profile.hasPin
                                  ? 'Quick profile + PIN'
                                  : 'Quick profile'
                                : 'Password account'}
                            </span>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatDate(profile.createdAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            {canPromote ? (
                              <Button
                                size="sm"
                                onClick={() => setTarget({ profile, nextRole: 'admin' })}
                              >
                                Promote to admin
                              </Button>
                            ) : canDemote ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setTarget({ profile, nextRole: 'student' })}
                              >
                                Demote to student
                              </Button>
                            ) : (
                              <Button size="sm" variant="outline" disabled>
                                {profile.isPrimaryAdmin
                                  ? 'Protected'
                                  : isSelf
                                    ? 'Current account'
                                    : 'No action'}
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <EmptyState
                icon={Users}
                title="No profiles match"
                description="Adjust the search or role filter."
              />
            )
          ) : null}
        </CardContent>
      </Card>

      <AlertDialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open && !changing) setTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {target?.nextRole === 'admin' ? 'Promote to admin?' : 'Demote to student?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {target?.nextRole === 'admin'
                ? `${target?.profile.username ?? 'This profile'} will be able to view profiles, promote or demote other admins, and manage admin-only features.`
                : `${target?.profile.username ?? 'This profile'} will lose admin access immediately.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={changing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void confirmRoleChange();
              }}
              disabled={changing}
            >
              {changing ? <Spinner /> : null}
              {target?.nextRole === 'admin' ? 'Promote' : 'Demote'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
