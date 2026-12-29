import type { TargetPaper } from '@/domain/auth';
import type { Difficulty, ExamCategory } from '@/domain/test/schema';
import type {
  AdminCatalogEntry,
  AdminProfilePage,
  AdminProfileQuery,
  AdminProfileSummary,
  AdminTestPage,
  Attempt,
  AttemptHistoryItem,
  AttemptResultDetails,
  AttemptResultRecord,
  AttemptStatus,
  AttemptWithContext,
  CatalogTestDetail,
  CatalogTestSummary,
  DeleteExamSectionResult,
  ExamSection,
  ResumedAttempt,
  StoredUser,
  TestDetail,
  TestImportRecord,
  TestSummary,
  TestVersion,
  User,
  UserRole,
} from '@/domain/entities';
import type { TestDefinition } from '@/domain/test/schema';

export interface TestListFilters {
  search?: string;
  category?: string;
  subject?: string;
  difficulty?: Difficulty;
  exam?: ExamCategory;
  includeArchived?: boolean;
}

export interface SettingsRepository {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface UserRepository {
  count(): Promise<number>;
  create(input: {
    id: string;
    username: string;
    email: string;
    passwordHash: string;
    createdAt: string;
  }): Promise<UserRole>;
  createPasswordless(input: {
    id: string;
    username: string;
    email: string;
    initials: string;
    createdAt: string;
    pinHash: string | null;
  }): Promise<User>;
  findById(id: string): Promise<StoredUser | null>;
  findByUsernameOrEmail(identifier: string): Promise<StoredUser | null>;
  listPublic(): Promise<User[]>;
  usernameExists(username: string): Promise<boolean>;
  emailExists(email: string): Promise<boolean>;
  updatePassword(userId: string, passwordHash: string, updatedAt: string): Promise<void>;
  updatePin(userId: string, pinHash: string | null, updatedAt: string): Promise<void>;
  updateTargetPaper(
    userId: string,
    targetPaper: TargetPaper | null,
    updatedAt: string,
  ): Promise<void>;
  softDelete(userId: string, updatedAt: string): Promise<void>;
}

export interface ImportDefinitionInput {
  definition: TestDefinition;
  contentHash: string;
  importedBy: string;
  warnings: string[];
  createdAt: string;
}

export interface ImportOutcome {
  testId: string;
  testVersionId: string;
  version: number;
}

export interface TestRepository {
  list(userId: string, filters?: TestListFilters): Promise<TestSummary[]>;
  getSummary(
    userId: string,
    testId: string,
    options?: { includeUnlinked?: boolean },
  ): Promise<TestSummary | null>;
  getDetail(userId: string, testId: string): Promise<TestDetail | null>;
  getLatestVersion(testId: string): Promise<TestVersion | null>;
  getVersionById(versionId: string): Promise<TestVersion | null>;
  findSummaryBySourceId(userId: string, sourceId: string): Promise<TestSummary | null>;
  findVersionByNumber(testId: string, version: number): Promise<TestVersion | null>;
  findVersionByHash(testId: string, contentHash: string): Promise<TestVersion | null>;
  recordImport(input: {
    testId: string;
    testVersionId: string;
    importedBy: string;
    contentHash: string;
    warnings: string[];
    createdAt: string;
  }): Promise<void>;
  importDefinition(input: ImportDefinitionInput): Promise<ImportOutcome>;
  /**
   * Writes a standalone immutable test/version without a `test_imports` link. Used for
   * system-published Daily Quizzes so they never appear in or get deleted from a
   * profile's personal library, while attempts still reference the same immutable rows.
   */
  materializeStandaloneDefinition(input: ImportDefinitionInput): Promise<ImportOutcome>;
  removeImports(userId: string, testId: string, deletedAt: string): Promise<number>;
  /** Atomically removes several import links and writes one tombstone per test. */
  removeImportsMany(userId: string, testIds: string[], deletedAt: string): Promise<number>;
  listQuestionIds(versionId: string): Promise<{ id: string; sourceId: string }[]>;
  setArchived(testId: string, archivedAt: string | null): Promise<void>;
  setExam(testId: string, exam: ExamCategory | null): Promise<void>;
  listImports(limit?: number): Promise<TestImportRecord[]>;
  listSubjects(): Promise<string[]>;
  listExamSections(): Promise<ExamSection[]>;
  listExamLibrary(exam?: string): Promise<CatalogTestSummary[]>;
  getExamLibraryEntry(entryId: string): Promise<CatalogTestDetail | null>;
}

export interface SaveProgressInput {
  attemptId: string;
  userId: string;
  sourceQuestionId: string;
  answerJson: string | null;
  isMarked: boolean;
  isVisited: boolean;
  currentQuestionIndex: number;
  updatedAt: string;
}

export interface ResumeAttemptInput {
  attemptId: string;
  userId: string;
  /** The pause instant this resume expects; guards against a double resume. */
  expectedPausedAt: string;
  deadlineAt: string;
  pausedSeconds: number;
  resumedAt: string;
}

export interface ExtendAttemptTimeInput {
  attemptId: string;
  userId: string;
  deadlineAt: string;
  durationSeconds: number;
  extendedAt: string;
}

export interface SubmitAttemptInput {
  result: AttemptResultRecord;
  submittedAt: string;
  submittedVia: 'manual' | 'timer';
  timeTakenSeconds: number;
}

export interface AttemptHistoryQuery {
  search?: string;
  status?: AttemptStatus | 'all';
  limit?: number;
  offset?: number;
}

export interface AttemptHistoryPage {
  items: AttemptHistoryItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface AttemptRepository {
  findInProgress(userId: string, testId?: string): Promise<Attempt | null>;
  create(attempt: Attempt, answers: AttemptWithContext['answers']): Promise<void>;
  getById(attemptId: string, userId: string): Promise<Attempt | null>;
  getContext(attemptId: string, userId: string): Promise<AttemptWithContext | null>;
  saveProgress(input: SaveProgressInput): Promise<void>;
  /** Freezes the attempt; false when it is no longer in progress or already paused. */
  pause(attemptId: string, userId: string, pausedAt: string): Promise<boolean>;
  /** Applies the shifted deadline and clears the pause; false when the pause moved on. */
  resume(input: ResumeAttemptInput): Promise<boolean>;
  /** Extends the attempt deadline and allotted duration; false when no longer in progress. */
  extendTime(input: ExtendAttemptTimeInput): Promise<boolean>;
  submit(attemptId: string, userId: string, input: SubmitAttemptInput): Promise<void>;
  listHistory(userId: string): Promise<AttemptHistoryItem[]>;
  listHistoryPage(userId: string, query?: AttemptHistoryQuery): Promise<AttemptHistoryPage>;
  listInProgress(userId: string): Promise<ResumedAttempt[]>;
  getResult(attemptId: string, userId: string): Promise<AttemptResultRecord | null>;
  listResultDetails(userId: string): Promise<AttemptResultDetails[]>;
}

export interface DailyQuizCacheEntry {
  date: string;
  paper: string;
  testId: string;
  testVersionId: string;
  revision: number;
  fetchedAt: string;
}

export interface DailyQuizRepository {
  getCache(date: string, paper: string): Promise<DailyQuizCacheEntry | null>;
  getLatestCache(paper: string): Promise<DailyQuizCacheEntry | null>;
  saveCache(entry: DailyQuizCacheEntry): Promise<void>;
}

export interface LeaderboardFilter {
  testId?: string;
  subject?: string;
  from?: string;
  to?: string;
}

export interface LeaderboardRow {
  attemptId: string;
  userId: string;
  username: string;
  testId: string;
  testTitle: string;
  totalScore: number;
  maxScore: number;
  percentage: number;
  accuracy: number;
  timeTakenSeconds: number;
  createdAt: string;
}

export interface LeaderboardRepository {
  list(filter?: LeaderboardFilter): Promise<LeaderboardRow[]>;
}

export interface AdminRepository {
  listProfiles(actorId: string, query?: AdminProfileQuery): Promise<AdminProfilePage>;
  setRole(actorId: string, profileId: string, role: UserRole): Promise<AdminProfileSummary>;
  deleteProfile(actorId: string, profileId: string): Promise<void>;
  createExamSection(
    actorId: string,
    input: { title: string; id?: string | null; sortOrder?: number | null },
  ): Promise<ExamSection>;
  deleteExamSection(actorId: string, examSectionId: string): Promise<DeleteExamSectionResult>;
  listTests(
    actorId: string,
    query?: { search?: string; limit?: number; offset?: number },
  ): Promise<AdminTestPage>;
  listCatalogEntries(actorId: string, examSectionId?: string): Promise<AdminCatalogEntry[]>;
  publishCatalogEntry(
    actorId: string,
    input: { testId: string; examSectionId: string; testVersionId?: string | null },
  ): Promise<void>;
  publishCatalogEntries(
    actorId: string,
    input: { testIds: string[]; examSectionId: string },
  ): Promise<void>;
  unpublishCatalogEntry(actorId: string, entryId: string): Promise<void>;
}
