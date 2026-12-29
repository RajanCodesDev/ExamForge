import { useState, type FormEvent } from 'react';
import {
  Archive,
  Library,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserRound,
  Users,
} from 'lucide-react';
import { toast } from '@/lib/toast';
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
import { Checkbox, Input, Label, Select } from '@/components/ui/input';
import { PageLoading, Spinner } from '@/components/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { AdminProfileSummary, ExamSection, UserRole } from '@/domain/entities';
import { errorMessage } from '@/domain/errors';
import { useAsync } from '@/hooks/useAsync';
import { formatDate } from '@/lib/format';
import { useCurrentUser } from '@/stores/auth';
import { DailyQuizPromptCard } from './DailyQuizPromptCard';

interface RoleChangeTarget {
  profile: AdminProfileSummary;
  nextRole: UserRole;
}

export function AdminPage() {
  const user = useCurrentUser();
  const { admin, testLibrary } = useServices();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all');
  const [target, setTarget] = useState<RoleChangeTarget | null>(null);
  const [changing, setChanging] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminProfileSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [newLibraryTitle, setNewLibraryTitle] = useState('');
  const [newLibraryCode, setNewLibraryCode] = useState('');
  const [creatingLibrary, setCreatingLibrary] = useState(false);
  const [deleteSectionTarget, setDeleteSectionTarget] = useState<ExamSection | null>(null);
  const [deletingSection, setDeletingSection] = useState(false);
  const [publishSearch, setPublishSearch] = useState('');
  const [selectedPublishIds, setSelectedPublishIds] = useState<Set<string>>(new Set());
  const [publishSectionId, setPublishSectionId] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [unpublishingId, setUnpublishingId] = useState<string | null>(null);

  const { state, reload } = useAsync(
    () => admin.listProfiles(user.id, { search, role: roleFilter }),
    [user.id, search, roleFilter],
  );

  const catalog = useAsync(
    async () => {
      const [sections, tests, entries] = await Promise.all([
        testLibrary.examSections(),
        admin.listTests(user.id, { limit: 100 }),
        admin.listCatalogEntries(user.id),
      ]);
      return { sections, tests: tests.items, entries };
    },
    [user.id],
  );

  const publishTests =
    catalog.state.status === 'success'
      ? catalog.state.data.tests.filter((test) => {
          const term = publishSearch.trim().toLowerCase();
          if (!term) return true;
          return (
            test.title.toLowerCase().includes(term) ||
            test.sourceId.toLowerCase().includes(term) ||
            test.subject.toLowerCase().includes(term)
          );
        })
      : [];
  const allPublishSelected =
    publishTests.length > 0 && publishTests.every((test) => selectedPublishIds.has(test.id));

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setSearch(searchInput.trim());
  }

  async function createExamLibrary(event: FormEvent) {
    event.preventDefault();
    setCreatingLibrary(true);
    try {
      const section = await admin.createExamSection(user.id, {
        title: newLibraryTitle,
        id: newLibraryCode.trim() || null,
      });
      toast.success(`Exam library "${section.title}" created.`);
      setNewLibraryTitle('');
      setNewLibraryCode('');
      catalog.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setCreatingLibrary(false);
    }
  }

  async function confirmDeleteExamLibrary() {
    if (!deleteSectionTarget) return;
    setDeletingSection(true);
    try {
      const result = await admin.deleteExamSection(user.id, deleteSectionTarget.id);
      toast.success(`Deleted exam library "${result.title}".`);
      if (publishSectionId === deleteSectionTarget.id) setPublishSectionId('');
      setDeleteSectionTarget(null);
      catalog.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDeletingSection(false);
    }
  }

  async function publishSelectedTests() {
    if (selectedPublishIds.size === 0 || !publishSectionId) return;
    const testIds = [...selectedPublishIds];
    setPublishing(true);
    try {
      await admin.publishCatalogEntries(user.id, {
        testIds,
        examSectionId: publishSectionId,
      });
      toast.success(
        `Published ${testIds.length} test${testIds.length === 1 ? '' : 's'} to the Exam Library.`,
      );
      setSelectedPublishIds(new Set());
      catalog.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setPublishing(false);
    }
  }

  function togglePublishTest(testId: string) {
    setSelectedPublishIds((previous) => {
      const next = new Set(previous);
      if (next.has(testId)) next.delete(testId);
      else next.add(testId);
      return next;
    });
  }

  function toggleAllPublishTests(testIds: string[]) {
    setSelectedPublishIds((previous) => {
      const next = new Set(previous);
      const allSelected = testIds.length > 0 && testIds.every((id) => next.has(id));
      for (const id of testIds) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }

  async function confirmDeleteProfile() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await admin.deleteProfile(user.id, deleteTarget.id);
      toast.success(`Deleted ${deleteTarget.username}.`);
      setDeleteTarget(null);
      reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDeleting(false);
    }
  }

  async function unpublishFromCatalog(entryId: string) {
    setUnpublishingId(entryId);
    try {
      await admin.unpublishCatalogEntry(user.id, entryId);
      toast.success('Removed from the Exam Library.');
      catalog.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setUnpublishingId(null);
    }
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
                            <div className="flex flex-wrap justify-end gap-2">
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
                              {!isSelf && !profile.isPrimaryAdmin ? (
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => setDeleteTarget(profile)}
                                >
                                  <Trash2 />
                                  Delete
                                </Button>
                              ) : null}
                            </div>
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

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Library className="size-4" />
            Exam libraries
          </CardTitle>
          <CardDescription>
            Create or delete exam library categories. Sections appear in onboarding, Settings,
            Daily Quiz, and the Test library exam filter.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form className="flex flex-wrap items-end gap-3" onSubmit={createExamLibrary}>
            <div className="min-w-[220px] flex-1 space-y-1.5">
              <Label htmlFor="new-library-title">Library name</Label>
              <Input
                id="new-library-title"
                value={newLibraryTitle}
                onChange={(event) => setNewLibraryTitle(event.target.value)}
                placeholder="e.g. SSC CGL"
                required
              />
            </div>
            <div className="min-w-[180px] space-y-1.5">
              <Label htmlFor="new-library-code">Code (optional)</Label>
              <Input
                id="new-library-code"
                value={newLibraryCode}
                onChange={(event) => setNewLibraryCode(event.target.value)}
                placeholder="e.g. ssc_cgl"
              />
            </div>
            <Button
              type="submit"
              disabled={creatingLibrary || newLibraryTitle.trim().length < 2}
            >
              {creatingLibrary ? <Spinner /> : <Plus />}
              Create library
            </Button>
          </form>
          {catalog.state.status === 'success' ? (
            catalog.state.data.sections.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {catalog.state.data.sections.map((section) => (
                  <div
                    key={section.id}
                    className="flex items-center gap-1 rounded-full border bg-secondary/60 py-1 pl-3 pr-1 text-xs"
                  >
                    <span className="font-medium">{section.title}</span>
                    <span className="font-normal text-muted-foreground">{section.id}</span>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-6 rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Delete exam library ${section.title}`}
                      title={`Delete ${section.title}`}
                      onClick={() => setDeleteSectionTarget(section)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No exam libraries yet. Create one above.
              </p>
            )
          ) : null}
        </CardContent>
      </Card>

      {catalog.state.status === 'success' ? (
        <DailyQuizPromptCard sections={catalog.state.data.sections} />
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Upload className="size-4" />
            Publish tests to Exam Library
          </CardTitle>
          <CardDescription>
            Publish the latest version of any test under an exam library. Students can start it
            without importing it into their personal library.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {catalog.state.status === 'loading' ? (
            <PageLoading label="Loading exam library data..." />
          ) : null}
          {catalog.state.status === 'error' ? (
            <ErrorPanel message={catalog.state.message} onRetry={catalog.reload} />
          ) : null}
          {catalog.state.status === 'success' ? (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[240px] flex-1 space-y-1.5">
                  <Label htmlFor="publish-test-search">Filter tests</Label>
                  <Input
                    id="publish-test-search"
                    value={publishSearch}
                    onChange={(event) => setPublishSearch(event.target.value)}
                    placeholder="Search title, source id, or subject"
                  />
                </div>
                <div className="min-w-[200px] space-y-1.5">
                  <Label htmlFor="publish-section">Exam library</Label>
                  <Select
                    id="publish-section"
                    value={publishSectionId}
                    onChange={(event) => setPublishSectionId(event.target.value)}
                  >
                    <option value="">Choose an exam library</option>
                    {catalog.state.data.sections.map((section) => (
                      <option key={section.id} value={section.id}>
                        {section.title}
                      </option>
                    ))}
                  </Select>
                </div>
                <Button
                  type="button"
                  onClick={() => void publishSelectedTests()}
                  disabled={publishing || selectedPublishIds.size === 0 || !publishSectionId}
                >
                  {publishing ? <Spinner /> : <Upload />}
                  Publish selected ({selectedPublishIds.size})
                </Button>
              </div>

              {publishTests.length > 0 ? (
                <div className="max-h-80 overflow-y-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">
                          <Checkbox
                            checked={allPublishSelected}
                            onChange={() =>
                              toggleAllPublishTests(publishTests.map((test) => test.id))
                            }
                            aria-label="Select all tests"
                          />
                        </TableHead>
                        <TableHead>Test</TableHead>
                        <TableHead>Subject</TableHead>
                        <TableHead>Version</TableHead>
                        <TableHead>Questions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {publishTests.map((test) => (
                        <TableRow key={test.id}>
                          <TableCell>
                            <Checkbox
                              checked={selectedPublishIds.has(test.id)}
                              onChange={() => togglePublishTest(test.id)}
                              aria-label={`Select ${test.title}`}
                            />
                          </TableCell>
                          <TableCell>
                            <p className="font-medium">{test.title}</p>
                            <p className="text-xs text-muted-foreground">{test.sourceId}</p>
                          </TableCell>
                          <TableCell>{test.subject}</TableCell>
                          <TableCell>v{test.latestVersion}</TableCell>
                          <TableCell>{test.totalQuestions}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No tests match this filter.</p>
              )}

              {catalog.state.data.entries.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Test</TableHead>
                      <TableHead>Exam library</TableHead>
                      <TableHead>Version</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Published</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {catalog.state.data.entries.map((entry) => (
                      <TableRow key={entry.entryId}>
                        <TableCell>
                          <p className="font-medium">{entry.title}</p>
                          <p className="text-xs text-muted-foreground">{entry.sourceId}</p>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">{entry.examSectionTitle}</Badge>
                        </TableCell>
                        <TableCell>v{entry.version}</TableCell>
                        <TableCell>
                          <Badge variant={entry.status === 'published' ? 'success' : 'outline'}>
                            {entry.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {entry.publishedAt
                            ? `${formatDate(entry.publishedAt)}${entry.publishedByName ? ` by ${entry.publishedByName}` : ''}`
                            : '—'}
                        </TableCell>
                        <TableCell className="text-right">
                          {entry.status === 'published' ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void unpublishFromCatalog(entry.entryId)}
                              disabled={unpublishingId === entry.entryId}
                            >
                              {unpublishingId === entry.entryId ? (
                                <Spinner />
                              ) : (
                                <Archive />
                              )}
                              Unpublish
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No tests have been published to the Exam Library yet.
                </p>
              )}
            </>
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

      <AlertDialog
        open={deleteSectionTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deletingSection) setDeleteSectionTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete exam library?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteSectionTarget?.title ?? 'This category'} will be removed from onboarding,
              Settings, Daily Quiz, and the Exam Library. Tests published under it will be removed
              from the global Exam Library, personal tests assigned to it lose their exam label,
              and students targeting it will be asked to choose another paper.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingSection}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                void confirmDeleteExamLibrary();
              }}
              disabled={deletingSection}
            >
              {deletingSection ? <Spinner /> : null}
              Delete library
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this user?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.username ?? 'This profile'} will be removed from the application. Its
              username and email are freed, credentials are cleared, and historical attempts remain
              in the database.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void confirmDeleteProfile();
              }}
              disabled={deleting}
            >
              {deleting ? <Spinner /> : null}
              Delete user
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
