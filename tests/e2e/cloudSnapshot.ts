import initSqlJs from 'sql.js';
import type { TestDefinition } from '../../src/domain/test/schema';

export interface SnapshotFixtureTest {
  definition: TestDefinition;
  exam: 'ASRB Prelims' | 'ASRB Mains' | 'NET English' | null;
}

function questionCount(definition: TestDefinition): number {
  return definition.sections.reduce((total, section) => total + section.questions.length, 0);
}

function totalMarks(definition: TestDefinition): number {
  return definition.sections.reduce(
    (total, section) =>
      total + section.questions.reduce((sum, question) => sum + question.marks, 0),
    0,
  );
}

/**
 * Builds a minimal profile snapshot database with the tables the public snapshot
 * reader queries. It is embedded in a mocked Supabase response so import-all is
 * deterministic and never touches the real cloud backend in E2E.
 */
export async function buildProfileSnapshot(
  ownerUsername: string,
  tests: SnapshotFixtureTest[],
): Promise<string> {
  const SQL = await initSqlJs();
  const database = new SQL.Database();
  try {
    database.run(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        is_deleted INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE tests (
        id TEXT PRIMARY KEY,
        source_id TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        subject TEXT NOT NULL,
        category TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        exam TEXT,
        tags_json TEXT NOT NULL,
        archived_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE test_versions (
        id TEXT PRIMARY KEY,
        test_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        total_marks REAL NOT NULL,
        question_count INTEGER NOT NULL,
        duration_seconds INTEGER NOT NULL,
        definition_json TEXT NOT NULL
      );
      CREATE TABLE test_imports (
        id TEXT PRIMARY KEY,
        test_id TEXT NOT NULL,
        test_version_id TEXT NOT NULL,
        imported_by TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    const ownerId = 'snapshot-owner';
    database.run('INSERT INTO users (id, username, is_deleted) VALUES (?, ?, 0)', [
      ownerId,
      ownerUsername,
    ]);

    tests.forEach(({ definition, exam }, index) => {
      const testId = `snapshot-test-${index}`;
      const versionId = `snapshot-version-${index}`;
      const createdAt = `2026-01-0${index + 1}T00:00:00.000Z`;
      database.run(
        `INSERT INTO tests
           (id, source_id, title, description, subject, category, difficulty, exam,
            tags_json, archived_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        [
          testId,
          definition.id,
          definition.title,
          definition.description,
          definition.subject,
          definition.category,
          definition.difficulty,
          exam,
          JSON.stringify(definition.tags ?? []),
          createdAt,
          createdAt,
        ],
      );
      database.run(
        `INSERT INTO test_versions
           (id, test_id, version, total_marks, question_count, duration_seconds, definition_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          versionId,
          testId,
          definition.version,
          totalMarks(definition),
          questionCount(definition),
          definition.durationSeconds,
          JSON.stringify(definition),
        ],
      );
      database.run(
        `INSERT INTO test_imports (id, test_id, test_version_id, imported_by, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [`snapshot-import-${index}`, testId, versionId, ownerId, createdAt],
      );
    });

    return Buffer.from(database.export()).toString('base64');
  } finally {
    database.close();
  }
}
