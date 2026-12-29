import type { TargetPaper } from '@/domain/auth';
import type {
  Difficulty,
  ExamCategory,
  QuestionType,
  TestDefinition,
  TestSection,
} from '@/domain/test/schema';
import type { AttemptResultComputation } from '@/domain/scoring';
import type { QuestionSnapshot } from '@/domain/questions/shared';

export type UserRole = 'admin' | 'student';

export interface User {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  createdAt: string;
  /** Short public code shown on profile cards (for example P-1A2B3C4D). */
  profileCode: string;
  initials: string;
  /** Passwordless profiles switch without entering a password. */
  passwordless: boolean;
  /** True when the profile has an optional PIN configured. The hash is never exposed. */
  hasPin: boolean;
  /** Paper chosen during onboarding; null until the profile completes onboarding. */
  targetPaper: TargetPaper | null;
}

export interface StoredUser extends User {
  passwordHash: string;
  pinHash: string | null;
}

export interface AdminProfileSummary {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  isPrimaryAdmin: boolean;
  isPasswordless: boolean;
  hasPin: boolean;
  targetPaper: TargetPaper | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminProfilePage {
  items: AdminProfileSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminProfileQuery {
  search?: string;
  role?: UserRole | 'all';
  limit?: number;
  offset?: number;
}

export interface AdminTestSummary {
  id: string;
  sourceId: string;
  title: string;
  description: string;
  subject: string;
  category: string;
  difficulty: Difficulty;
  exam: string | null;
  archivedAt: string | null;
  latestVersion: number;
  latestVersionId: string;
  totalQuestions: number;
  totalMarks: number;
  durationSeconds: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminTestPage {
  items: AdminTestSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminCatalogEntry {
  entryId: string;
  testId: string;
  sourceId: string;
  title: string;
  testVersionId: string;
  version: number;
  examSectionId: string;
  examSectionTitle: string;
  status: 'draft' | 'published' | 'archived';
  publishedAt: string | null;
  publishedByName: string | null;
}

export type AttemptStatus = 'in_progress' | 'submitted' | 'abandoned';
export type SubmissionReason = 'manual' | 'timer';

export interface TestSummary {
  id: string;
  sourceId: string;
  title: string;
  description: string;
  category: string;
  subject: string;
  difficulty: Difficulty;
  /** Optional exam-section label assigned in the library. */
  exam: ExamCategory | null;
  tags: string[];
  archivedAt: string | null;
  latestVersion: number;
  totalQuestions: number;
  durationSeconds: number;
  totalMarks: number;
  passingMarks: number;
  createdAt: string;
  updatedAt: string;
  attemptCount: number;
  bestScore: number | null;
  /** True when this profile imported any version of the test. */
  importedByCurrentUser: boolean;
}

export interface TestVersion {
  id: string;
  testId: string;
  version: number;
  contentHash: string;
  definition: TestDefinition;
  totalMarks: number;
  questionCount: number;
  durationSeconds: number;
  importedBy: string;
  createdAt: string;
}

export interface TestDetail extends TestSummary {
  versions: TestVersion[];
}

export interface ExamSection {
  id: string;
  title: string;
  sortOrder: number;
}

export interface DeleteExamSectionResult {
  deleted: boolean;
  examSectionId: string;
  title: string;
  removedCatalogEntries: number;
  clearedTargets: number;
  clearedTests: number;
}

/** A published entry in the global Exam Library, separate from personal imports. */
export interface CatalogTestSummary {
  entryId: string;
  testId: string;
  testVersionId: string;
  sourceId: string;
  exam: string;
  examSectionId: string;
  examSectionTitle: string;
  title: string;
  description: string;
  subject: string;
  category: string;
  difficulty: Difficulty;
  tags: string[];
  version: number;
  totalQuestions: number;
  totalMarks: number;
  passingMarks: number;
  durationSeconds: number;
  createdAt: string;
  updatedAt: string;
}

export interface CatalogTestDetail extends CatalogTestSummary {
  definition: TestDefinition;
}

export interface TestImportRecord {
  id: string;
  testId: string;
  testVersionId: string;
  testTitle: string;
  version: number;
  contentHash: string;
  importedBy: string;
  importedByName: string;
  warnings: string[];
  createdAt: string;
}

export interface Attempt {
  id: string;
  userId: string;
  testId: string;
  testVersionId: string;
  status: AttemptStatus;
  startedAt: string;
  deadlineAt: string;
  durationSeconds: number;
  submittedAt: string | null;
  submittedVia: SubmissionReason | null;
  timeTakenSeconds: number | null;
  /** Set while the exam is paused; the deadline is frozen until resume shifts it. */
  pausedAt: string | null;
  /** Completed pause time in whole seconds, excluded from the recorded time taken. */
  pausedSeconds: number;
  currentQuestionIndex: number;
  lastActivityAt: string;
  createdAt: string;
}

export interface AttemptAnswer {
  id: string;
  attemptId: string;
  questionId: string;
  position: number;
  answer: unknown;
  isMarked: boolean;
  isVisited: boolean;
  questionSnapshot: QuestionSnapshot;
  updatedAt: string;
}

export interface AttemptWithContext {
  attempt: Attempt;
  test: TestSummary;
  testVersion: TestVersion;
  questions: QuestionSnapshot[];
  answers: AttemptAnswer[];
}

export interface ResumedAttempt {
  attempt: Attempt;
  test: TestSummary;
}

export interface AttemptResultRecord {
  id: string;
  attemptId: string;
  userId: string;
  testId: string;
  testVersionId: string;
  totalScore: number;
  maxScore: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  accuracy: number;
  timeTakenSeconds: number;
  sectionStats: AttemptResultComputation['sectionStats'];
  topicStats: AttemptResultComputation['topicStats'];
  questionResults: AttemptResultComputation['questionResults'];
  createdAt: string;
}

/**
 * A result row joined to the metadata of the exact test version used by the attempt.
 * `testTitle` and `subject` are read from the immutable version definition so a later
 * test update cannot rewrite historical labels.
 */
export interface AttemptResultDetails extends AttemptResultRecord {
  testTitle: string;
  subject: string;
  testVersion: number;
}

export interface AttemptHistoryItem {
  attemptId: string;
  testId: string;
  testTitle: string;
  subject: string;
  testVersion: number;
  status: AttemptStatus;
  totalScore: number | null;
  maxScore: number | null;
  percentage: number | null;
  accuracy: number | null;
  timeTakenSeconds: number | null;
  submittedAt: string | null;
  startedAt: string;
}

export interface QuestionTypeDistribution {
  type: QuestionType;
  count: number;
}

export interface TestPreviewStats {
  totalQuestions: number;
  sectionCount: number;
  totalMarks: number;
  durationSeconds: number;
  typeDistribution: QuestionTypeDistribution[];
}

export interface TestPreview {
  definition: TestDefinition;
  stats: TestPreviewStats;
  warnings: string[];
  contentHash: string;
}

export interface ImportValidationError {
  path: string;
  message: string;
}

export interface ImportValidationResult {
  ok: boolean;
  errors: ImportValidationError[];
  preview?: TestPreview;
  existingImport?: {
    version: number;
    createdAt: string;
    identical: boolean;
    /** Whether this exact version is already linked to the current profile's library. */
    importedByCurrentUser: boolean;
  };
}

export type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; errors: ImportValidationError[] };

export interface SectionSummary {
  id: string;
  title: string;
  description?: string;
  questionCount: number;
  totalMarks: number;
  questions: TestSection['questions'];
}

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };
