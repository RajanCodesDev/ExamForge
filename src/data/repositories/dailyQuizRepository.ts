import type { RpcClient } from '@/data/rpcClient';
import type { DailyQuizRepository, DailyQuizCacheEntry } from './interfaces';

export class SupabaseDailyQuizRepository implements DailyQuizRepository {
  constructor(private readonly rpc: RpcClient) {}

  async getCache(date: string, paper: string): Promise<DailyQuizCacheEntry | null> {
    const row = await this.rpc.rpc<Record<string, unknown> | null>('app_daily_quiz_cache_get', {
      p_date: date,
      p_paper: paper,
    });
    if (!row) return null;
    return {
      date: String(row.date),
      paper: row.paper as DailyQuizCacheEntry['paper'],
      testId: String(row.testId),
      testVersionId: String(row.testVersionId),
      revision: Number(row.revision),
      fetchedAt: String(row.fetchedAt),
    };
  }

  async getLatestCache(paper: string): Promise<DailyQuizCacheEntry | null> {
    const row = await this.rpc.rpc<Record<string, unknown> | null>('app_daily_quiz_cache_get_latest', {
      p_paper: paper,
    });
    if (!row) return null;
    return {
      date: String(row.date),
      paper: row.paper as DailyQuizCacheEntry['paper'],
      testId: String(row.testId),
      testVersionId: String(row.testVersionId),
      revision: Number(row.revision),
      fetchedAt: String(row.fetchedAt),
    };
  }

  async saveCache(entry: DailyQuizCacheEntry): Promise<void> {
    await this.rpc.rpc('app_daily_quiz_cache_save', {
      p_date: entry.date,
      p_paper: entry.paper,
      p_test_id: entry.testId,
      p_test_version_id: entry.testVersionId,
      p_revision: entry.revision,
      p_fetched_at: entry.fetchedAt,
    });
  }
}

export { SupabaseDailyQuizRepository as SqliteDailyQuizRepository };
export { SupabaseDailyQuizRepository as PostgresDailyQuizRepository };