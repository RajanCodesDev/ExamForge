import type { SqlStatement } from '@/data/driver';

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

const initialSchema: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY NOT NULL,
    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('admin', 'student')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS tests (
    id TEXT PRIMARY KEY NOT NULL,
    source_id TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL,
    subject TEXT NOT NULL,
    difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
    tags_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags_json)),
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tests_archived ON tests (archived_at)`,
  `CREATE INDEX IF NOT EXISTS idx_tests_subject ON tests (subject)`,

  `CREATE TABLE IF NOT EXISTS test_versions (
    id TEXT PRIMARY KEY NOT NULL,
    test_id TEXT NOT NULL REFERENCES tests (id) ON DELETE RESTRICT,
    version INTEGER NOT NULL CHECK (version >= 1),
    content_hash TEXT NOT NULL,
    definition_json TEXT NOT NULL CHECK (json_valid(definition_json)),
    total_marks REAL NOT NULL CHECK (total_marks >= 0),
    question_count INTEGER NOT NULL CHECK (question_count >= 0),
    duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
    passing_marks REAL NOT NULL DEFAULT 0 CHECK (passing_marks >= 0),
    imported_by TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    created_at TEXT NOT NULL,
    UNIQUE (test_id, version),
    UNIQUE (test_id, content_hash)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_test_versions_test ON test_versions (test_id, version DESC)`,

  `CREATE TABLE IF NOT EXISTS test_sections (
    id TEXT PRIMARY KEY NOT NULL,
    test_version_id TEXT NOT NULL REFERENCES test_versions (id) ON DELETE RESTRICT,
    source_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    order_index INTEGER NOT NULL CHECK (order_index >= 0),
    question_count INTEGER NOT NULL CHECK (question_count >= 0),
    total_marks REAL NOT NULL CHECK (total_marks >= 0),
    UNIQUE (test_version_id, source_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_test_sections_version ON test_sections (test_version_id, order_index)`,

  `CREATE TABLE IF NOT EXISTS questions (
    id TEXT PRIMARY KEY NOT NULL,
    test_version_id TEXT NOT NULL REFERENCES test_versions (id) ON DELETE RESTRICT,
    section_id TEXT NOT NULL REFERENCES test_sections (id) ON DELETE RESTRICT,
    source_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN (
      'single_choice', 'multiple_choice', 'true_false',
      'assertion_reason', 'match_the_following', 'ordering'
    )),
    order_index INTEGER NOT NULL CHECK (order_index >= 0),
    marks REAL NOT NULL CHECK (marks > 0),
    negative_marks REAL NOT NULL DEFAULT 0 CHECK (negative_marks >= 0),
    snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
    UNIQUE (test_version_id, source_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_questions_version ON questions (test_version_id, order_index)`,
  `CREATE INDEX IF NOT EXISTS idx_questions_section ON questions (section_id)`,

  `CREATE TABLE IF NOT EXISTS test_attempts (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    test_id TEXT NOT NULL REFERENCES tests (id) ON DELETE RESTRICT,
    test_version_id TEXT NOT NULL REFERENCES test_versions (id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'abandoned')),
    started_at TEXT NOT NULL,
    deadline_at TEXT NOT NULL,
    duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
    submitted_at TEXT,
    submitted_via TEXT CHECK (submitted_via IN ('manual', 'timer')),
    time_taken_seconds INTEGER,
    current_question_index INTEGER NOT NULL DEFAULT 0 CHECK (current_question_index >= 0),
    last_activity_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    CHECK (status <> 'submitted' OR submitted_at IS NOT NULL)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_attempts_user_status ON test_attempts (user_id, status, last_activity_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_attempts_user_test ON test_attempts (user_id, test_id, started_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_attempts_deadline ON test_attempts (status, deadline_at)`,

  `CREATE TABLE IF NOT EXISTS attempt_answers (
    id TEXT PRIMARY KEY NOT NULL,
    attempt_id TEXT NOT NULL REFERENCES test_attempts (id) ON DELETE RESTRICT,
    question_id TEXT NOT NULL REFERENCES questions (id) ON DELETE RESTRICT,
    source_question_id TEXT NOT NULL,
    position INTEGER NOT NULL CHECK (position >= 0),
    answer_json TEXT CHECK (answer_json IS NULL OR json_valid(answer_json)),
    is_marked INTEGER NOT NULL DEFAULT 0 CHECK (is_marked IN (0, 1)),
    is_visited INTEGER NOT NULL DEFAULT 0 CHECK (is_visited IN (0, 1)),
    question_snapshot_json TEXT NOT NULL CHECK (json_valid(question_snapshot_json)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (attempt_id, question_id),
    UNIQUE (attempt_id, source_question_id),
    UNIQUE (attempt_id, position)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_answers_attempt ON attempt_answers (attempt_id, position)`,

  `CREATE TABLE IF NOT EXISTS attempt_results (
    id TEXT PRIMARY KEY NOT NULL,
    attempt_id TEXT NOT NULL UNIQUE REFERENCES test_attempts (id) ON DELETE RESTRICT,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    test_id TEXT NOT NULL REFERENCES tests (id) ON DELETE RESTRICT,
    test_version_id TEXT NOT NULL REFERENCES test_versions (id) ON DELETE RESTRICT,
    total_score REAL NOT NULL,
    max_score REAL NOT NULL CHECK (max_score >= 0),
    percentage REAL NOT NULL,
    correct_count INTEGER NOT NULL CHECK (correct_count >= 0),
    incorrect_count INTEGER NOT NULL CHECK (incorrect_count >= 0),
    unanswered_count INTEGER NOT NULL CHECK (unanswered_count >= 0),
    accuracy REAL NOT NULL CHECK (accuracy >= 0 AND accuracy <= 100),
    time_taken_seconds INTEGER NOT NULL CHECK (time_taken_seconds >= 0),
    section_stats_json TEXT NOT NULL CHECK (json_valid(section_stats_json)),
    topic_stats_json TEXT NOT NULL CHECK (json_valid(topic_stats_json)),
    question_results_json TEXT NOT NULL CHECK (json_valid(question_results_json)),
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_results_user ON attempt_results (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_results_user_test ON attempt_results (user_id, test_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_results_test ON attempt_results (test_id, percentage DESC)`,

  `CREATE TABLE IF NOT EXISTS test_imports (
    id TEXT PRIMARY KEY NOT NULL,
    test_id TEXT NOT NULL REFERENCES tests (id) ON DELETE RESTRICT,
    test_version_id TEXT NOT NULL REFERENCES test_versions (id) ON DELETE RESTRICT,
    imported_by TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    content_hash TEXT NOT NULL,
    warnings_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(warnings_json)),
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_imports_created ON test_imports (created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_imports_test ON test_imports (test_id, created_at DESC)`,

  `CREATE VIEW IF NOT EXISTS user_statistics AS
    SELECT
      user_id,
      COUNT(*) AS total_attempts,
      ROUND(AVG(percentage), 2) AS average_percentage,
      MAX(percentage) AS highest_percentage,
      MIN(percentage) AS lowest_percentage,
      ROUND(AVG(accuracy), 2) AS average_accuracy,
      SUM(time_taken_seconds) AS total_time_seconds
    FROM attempt_results
    GROUP BY user_id`,

  `CREATE TRIGGER IF NOT EXISTS trg_test_versions_no_update
    BEFORE UPDATE ON test_versions
    BEGIN SELECT RAISE(ABORT, 'test versions are immutable'); END`,
  `CREATE TRIGGER IF NOT EXISTS trg_test_versions_no_delete
    BEFORE DELETE ON test_versions
    BEGIN SELECT RAISE(ABORT, 'test versions cannot be deleted'); END`,
  `CREATE TRIGGER IF NOT EXISTS trg_test_sections_no_update
    BEFORE UPDATE ON test_sections
    BEGIN SELECT RAISE(ABORT, 'test sections are immutable'); END`,
  `CREATE TRIGGER IF NOT EXISTS trg_test_sections_no_delete
    BEFORE DELETE ON test_sections
    BEGIN SELECT RAISE(ABORT, 'test sections cannot be deleted'); END`,
  `CREATE TRIGGER IF NOT EXISTS trg_questions_no_update
    BEFORE UPDATE ON questions
    BEGIN SELECT RAISE(ABORT, 'questions of a test version are immutable'); END`,
  `CREATE TRIGGER IF NOT EXISTS trg_questions_no_delete
    BEFORE DELETE ON questions
    BEGIN SELECT RAISE(ABORT, 'questions of a test version cannot be deleted'); END`,
  `CREATE TRIGGER IF NOT EXISTS trg_results_no_update
    BEFORE UPDATE ON attempt_results
    BEGIN SELECT RAISE(ABORT, 'attempt results are immutable'); END`,
  `CREATE TRIGGER IF NOT EXISTS trg_results_no_delete
    BEFORE DELETE ON attempt_results
    BEGIN SELECT RAISE(ABORT, 'attempt results cannot be deleted'); END`,
  `CREATE TRIGGER IF NOT EXISTS trg_submitted_attempts_no_update
    BEFORE UPDATE ON test_attempts
    WHEN OLD.status = 'submitted'
    BEGIN SELECT RAISE(ABORT, 'submitted attempts are immutable'); END`,
  `CREATE TRIGGER IF NOT EXISTS trg_submitted_answers_no_update
    BEFORE UPDATE ON attempt_answers
    WHEN (SELECT status FROM test_attempts WHERE id = OLD.attempt_id) = 'submitted'
    BEGIN SELECT RAISE(ABORT, 'answers of a submitted attempt are immutable'); END`,
  `CREATE TRIGGER IF NOT EXISTS trg_submitted_answers_no_delete
    BEFORE DELETE ON attempt_answers
    WHEN (SELECT status FROM test_attempts WHERE id = OLD.attempt_id) = 'submitted'
    BEGIN SELECT RAISE(ABORT, 'answers of a submitted attempt cannot be deleted'); END`,
];

/**
 * Local profiles add optional passwordless identities, initials, a short public profile
 * code, and an optional PIN hash. Existing rows are backfilled in place: no table is
 * dropped or recreated, so every attempt, version, and result keeps its foreign keys.
 *
 * The partial unique index closes the race that allowed two concurrent starts to create
 * duplicate in-progress attempts for one profile and test. Older duplicates (if any) are
 * preserved as abandoned attempts rather than deleted.
 */
const localProfilesAndIntegrity: string[] = [
  `ALTER TABLE users ADD COLUMN initials TEXT`,
  `ALTER TABLE users ADD COLUMN profile_code TEXT`,
  `ALTER TABLE users ADD COLUMN pin_hash TEXT`,
  `ALTER TABLE users ADD COLUMN is_passwordless INTEGER NOT NULL DEFAULT 0 CHECK (is_passwordless IN (0, 1))`,

  `UPDATE users
   SET initials = UPPER(SUBSTR(REPLACE(username, ' ', ''), 1, 2))
   WHERE initials IS NULL OR TRIM(initials) = ''`,
  `UPDATE users
   SET profile_code = 'P-' || UPPER(SUBSTR(REPLACE(id, '-', ''), 1, 8))
   WHERE profile_code IS NULL OR TRIM(profile_code) = ''`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_profile_code ON users (profile_code)`,

  `CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY NOT NULL,
    value_json TEXT NOT NULL CHECK (json_valid(value_json)),
    updated_at TEXT NOT NULL
  )`,

  `UPDATE test_attempts
   SET status = 'abandoned'
   WHERE status = 'in_progress'
     AND EXISTS (
       SELECT 1 FROM test_attempts newer
       WHERE newer.user_id = test_attempts.user_id
         AND newer.test_id = test_attempts.test_id
         AND newer.status = 'in_progress'
         AND (
           newer.started_at > test_attempts.started_at
           OR (newer.started_at = test_attempts.started_at AND newer.id > test_attempts.id)
         )
     )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_attempts_one_in_progress
   ON test_attempts (user_id, test_id) WHERE status = 'in_progress'`,
];

/**
 * Mid-exam pause support. `paused_at` marks a frozen attempt (NULL while running) and
 * `paused_seconds` accumulates completed pause time so result "time taken" excludes it.
 * The deadline is shifted forward on resume; existing attempts are untouched and default
 * to a running, never-paused state.
 */
const attemptPauseSupport: string[] = [
  `ALTER TABLE test_attempts ADD COLUMN paused_at TEXT`,
  `ALTER TABLE test_attempts ADD COLUMN paused_seconds INTEGER NOT NULL DEFAULT 0 CHECK (paused_seconds >= 0)`,
];

/**
 * Profile deletion keeps the `users` row (attempts, results, and test provenance keep
 * their foreign keys) but marks it deleted and frees the username/email so the name
 * can be reused. Deleted profiles are hidden from every profile lookup.
 */
const profileSoftDelete: string[] = [
  `ALTER TABLE users ADD COLUMN is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1))`,
];

/**
 * Per-profile tombstones for tests removed from a library. The test/version rows stay
 * (attempts and other profiles' copies reference them), but the deleting profile no
 * longer sees the test in any library listing until it imports the test again.
 */
const testDeletionTombstones: string[] = [
  `CREATE TABLE IF NOT EXISTS test_deletions (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    test_id TEXT NOT NULL REFERENCES tests (id) ON DELETE RESTRICT,
    deleted_at TEXT NOT NULL,
    PRIMARY KEY (user_id, test_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_test_deletions_user ON test_deletions (user_id)`,
];

/**
 * Optional exam-section labels on the library test row. Metadata only: the versioned
 * definition and its content hash are untouched, and existing tests start unassigned.
 */
const testExamAssignment: string[] = [
  `ALTER TABLE tests ADD COLUMN exam TEXT CHECK (
    exam IS NULL OR exam IN ('ASRB Prelims', 'ASRB Mains', 'NET English')
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tests_exam ON tests (exam)`,
];

/**
 * Onboarding paper preference. Existing profiles start NULL so they are asked once,
 * and the app accepts only the currently offered ASRB papers.
 */
const targetPaperPreference: string[] = [
  `ALTER TABLE users ADD COLUMN target_paper TEXT CHECK (
    target_paper IS NULL OR target_paper IN ('ASRB Prelims', 'ASRB Mains')
  )`,
];

/**
 * Local cache pointer from a calendar date and paper to the immutable standalone test
 * version materialized for that published Daily Quiz. Daily quizzes are intentionally
 * not linked through `test_imports`, so they never appear in or get deleted from the
 * personal library while their attempts and results remain first-class history.
 */
const dailyQuizCache: string[] = [
  `CREATE TABLE IF NOT EXISTS daily_quiz_cache (
    quiz_date TEXT NOT NULL,
    paper TEXT NOT NULL CHECK (paper IN ('ASRB Prelims', 'ASRB Mains')),
    test_id TEXT NOT NULL REFERENCES tests (id) ON DELETE RESTRICT,
    test_version_id TEXT NOT NULL REFERENCES test_versions (id) ON DELETE RESTRICT,
    revision INTEGER NOT NULL CHECK (revision >= 1),
    fetched_at TEXT NOT NULL,
    PRIMARY KEY (quiz_date, paper)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_daily_quiz_cache_paper_date
   ON daily_quiz_cache (paper, quiz_date DESC)`,
];

export const migrations: Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    statements: initialSchema,
  },
  {
    version: 2,
    name: 'local_profiles_and_attempt_integrity',
    statements: localProfilesAndIntegrity,
  },
  {
    version: 3,
    name: 'attempt_pause_support',
    statements: attemptPauseSupport,
  },
  {
    version: 4,
    name: 'profile_soft_delete',
    statements: profileSoftDelete,
  },
  {
    version: 5,
    name: 'test_deletion_tombstones',
    statements: testDeletionTombstones,
  },
  {
    version: 6,
    name: 'test_exam_assignment',
    statements: testExamAssignment,
  },
  {
    version: 7,
    name: 'target_paper_preference',
    statements: targetPaperPreference,
  },
  {
    version: 8,
    name: 'daily_quiz_cache',
    statements: dailyQuizCache,
  },
];

export function migrationStatements(migrationsToApply: readonly Migration[]): SqlStatement[] {
  return migrationsToApply.flatMap((migration) => [
    ...migration.statements.map((sql) => ({ sql })),
    {
      sql: 'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      params: [migration.version, migration.name, new Date().toISOString()],
    },
  ]);
}
