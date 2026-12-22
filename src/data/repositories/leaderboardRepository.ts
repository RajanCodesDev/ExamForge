import type { RpcClient } from '@/data/rpcClient';
import type { LeaderboardFilter, LeaderboardRepository, LeaderboardRow } from './interfaces';

export class SupabaseLeaderboardRepository implements LeaderboardRepository {
  constructor(private readonly rpc: RpcClient) {}

  async list(filter: LeaderboardFilter = {}): Promise<LeaderboardRow[]> {
    const rows = await this.rpc.rpc<unknown[]>('app_leaderboard_list', {
      p_test_id: filter.testId || null,
      p_subject: filter.subject || null,
      p_from: filter.from || null,
      p_to: filter.to || null,
    });
    return (Array.isArray(rows) ? rows : []).map((row) => {
      const r = row as Record<string, unknown>;
      return {
        attemptId: String(r.attemptId),
        userId: String(r.userId),
        username: String(r.username),
        testId: String(r.testId),
        testTitle: String(r.testTitle),
        totalScore: Number(r.totalScore),
        maxScore: Number(r.maxScore),
        percentage: Number(r.percentage),
        accuracy: Number(r.accuracy),
        timeTakenSeconds: Number(r.timeTakenSeconds),
        createdAt: String(r.createdAt),
      };
    });
  }
}

export { SupabaseLeaderboardRepository as SqliteLeaderboardRepository };
export { SupabaseLeaderboardRepository as PostgresLeaderboardRepository };