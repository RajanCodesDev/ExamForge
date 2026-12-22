import initSqlJs from 'sql.js';
import type { Database, SqlValue } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { isExamCategory, type ExamCategory } from '@/domain/test/schema';

export interface SnapshotTestRecord {
  sourceId: string;
  title: string;
  description: string;
  subject: string;
  category: string;
  difficulty: string;
  exam: ExamCategory | null;
  tags: string[];
  version: number;
  totalMarks: number;
  questionCount: number;
  durationSeconds: number;
  definitionJson: string;
  createdAt: string;
  importedAt: string | null;
}

export interface SnapshotUserTests {
  ownerUsername: string;
  tests: SnapshotTestRecord[];
}

interface UserRow {
  id: string;
  username: string;
}

interface TestRow {
  sourceId: string;
  title: string;
  description: string;
  subject: string;
  category: string;
  difficulty: string;
  exam: string | null;
  tagsJson: string;
  version: number;
  totalMarks: number;
  questionCount: number;
  durationSeconds: number;
  definitionJson: string;
  createdAt: string;
  importedAt: string | null;
}

let sqlLoader: ReturnType<typeof initSqlJs> | null = null;

function loadSql(): ReturnType<typeof initSqlJs> {
  if (!sqlLoader) {
    sqlLoader = initSqlJs({ locateFile: () => wasmUrl });
  }
  return sqlLoader;
}

function selectRows<T>(database: Database, sql: string, params: SqlValue[] = []): T[] {
  const statement = database.prepare(sql);
  try {
    statement.bind(params);
    const rows: T[] = [];
    while (statement.step()) {
      rows.push(statement.getAsObject() as unknown as T);
    }
    return rows;
  } finally {
    statement.free();
  }
}

function parseTags(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((tag): tag is string => typeof tag === 'string')
      : [];
  } catch {
    return [];
  }
}

/**
 * Reads the tests a profile imported into its library from a database snapshot.
 * Returns null when the snapshot has no active profile with that username.
 */
export function readSnapshotUserTests(
  database: Database,
  username: string,
): SnapshotUserTests | null {
  const name = username.trim();
  if (!name) return null;

  const userColumns = selectRows<{ name: string }>(database, 'PRAGMA table_info(users)').map(
    (column) => column.name,
  );
  const deletedClause = userColumns.includes('is_deleted') ? 'AND is_deleted = 0' : '';
  const users = selectRows<UserRow>(
    database,
    `SELECT id, username FROM users
      WHERE username = ? COLLATE NOCASE ${deletedClause}
      LIMIT 1`,
    [name],
  );
  const user = users[0];
  if (!user) return null;

  // Older snapshots predate the exam column; treat them as unassigned instead of failing.
  const testColumns = selectRows<{ name: string }>(database, 'PRAGMA table_info(tests)').map(
    (column) => column.name,
  );
  const examColumn = testColumns.includes('exam') ? 't.exam' : 'NULL';

  const rows = selectRows<TestRow>(
    database,
    `SELECT
       t.source_id AS sourceId,
       t.title AS title,
       t.description AS description,
       t.subject AS subject,
       t.category AS category,
       t.difficulty AS difficulty,
       ${examColumn} AS exam,
       t.tags_json AS tagsJson,
       t.created_at AS createdAt,
       v.version AS version,
       v.total_marks AS totalMarks,
       v.question_count AS questionCount,
       v.duration_seconds AS durationSeconds,
       v.definition_json AS definitionJson,
       (
         SELECT MAX(i.created_at)
         FROM test_imports i
         WHERE i.test_id = t.id AND i.imported_by = ?
       ) AS importedAt
     FROM tests t
     JOIN test_versions v
       ON v.test_id = t.id
      AND v.version = (SELECT MAX(version) FROM test_versions WHERE test_id = t.id)
     WHERE t.archived_at IS NULL
       AND EXISTS (
         SELECT 1 FROM test_imports i
         WHERE i.test_id = t.id AND i.imported_by = ?
       )
     ORDER BY t.updated_at DESC, t.title ASC`,
    [user.id, user.id],
  );

  return {
    ownerUsername: user.username,
    tests: rows.map((row) => ({
      sourceId: row.sourceId,
      title: row.title,
      description: row.description ?? '',
      subject: row.subject,
      category: row.category,
      difficulty: row.difficulty,
      exam: isExamCategory(row.exam) ? row.exam : null,
      tags: parseTags(row.tagsJson),
      version: Number(row.version),
      totalMarks: Number(row.totalMarks),
      questionCount: Number(row.questionCount),
      durationSeconds: Number(row.durationSeconds),
      definitionJson: row.definitionJson,
      createdAt: row.createdAt,
      importedAt: row.importedAt ?? null,
    })),
  };
}

/** Opens a SQLite snapshot and reads one profile's imported tests from it. */
export async function readProfileSnapshotTests(
  snapshot: Uint8Array,
  username: string,
): Promise<SnapshotUserTests | null> {
  const SQL = await loadSql();
  const database = new SQL.Database(snapshot);
  try {
    return readSnapshotUserTests(database, username);
  } finally {
    database.close();
  }
}
