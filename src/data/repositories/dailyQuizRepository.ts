import type { SqlDriver } from '@/data/driver';
import { isTargetPaper, type TargetPaper } from '@/domain/auth';
import type { DailyQuizCacheEntry, DailyQuizRepository } from './interfaces';

interface CacheRow {
  date: string;
  paper: string;
  testId: string;
  testVersionId: string;
  revision: number;
  fetchedAt: string;
}

const CACHE_SELECT = `
  SELECT quiz_date AS date, paper, test_id AS testId, test_version_id AS testVersionId,
         revision, fetched_at AS fetchedAt
  FROM daily_quiz_cache
`;

function mapCacheRow(row: CacheRow): DailyQuizCacheEntry | null {
  if (!isTargetPaper(row.paper)) return null;
  return {
    date: row.date,
    paper: row.paper,
    testId: row.testId,
    testVersionId: row.testVersionId,
    revision: Number(row.revision),
    fetchedAt: row.fetchedAt,
  };
}

export class SqliteDailyQuizRepository implements DailyQuizRepository {
  constructor(private readonly db: SqlDriver) {}

  async getCache(date: string, paper: TargetPaper): Promise<DailyQuizCacheEntry | null> {
    const rows = await this.db.select<CacheRow>(
      `${CACHE_SELECT} WHERE quiz_date = ? AND paper = ? LIMIT 1`,
      [date, paper],
    );
    return rows[0] ? mapCacheRow(rows[0]) : null;
  }

  async getLatestCache(paper: TargetPaper): Promise<DailyQuizCacheEntry | null> {
    const rows = await this.db.select<CacheRow>(
      `${CACHE_SELECT} WHERE paper = ? ORDER BY quiz_date DESC LIMIT 1`,
      [paper],
    );
    return rows[0] ? mapCacheRow(rows[0]) : null;
  }

  async saveCache(entry: DailyQuizCacheEntry): Promise<void> {
    await this.db.execute(
      `INSERT INTO daily_quiz_cache
         (quiz_date, paper, test_id, test_version_id, revision, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (quiz_date, paper) DO UPDATE SET
         test_id = excluded.test_id,
         test_version_id = excluded.test_version_id,
         revision = excluded.revision,
         fetched_at = excluded.fetched_at`,
      [entry.date, entry.paper, entry.testId, entry.testVersionId, entry.revision, entry.fetchedAt],
    );
  }
}
