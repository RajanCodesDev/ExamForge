import type { SqlDriver, SqlValue } from '@/data/driver';
import type {
  LeaderboardFilter,
  LeaderboardRepository,
  LeaderboardRow,
} from './interfaces';

interface RankedRow {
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

export class SqliteLeaderboardRepository implements LeaderboardRepository {
  constructor(private readonly db: SqlDriver) {}

  async list(filter: LeaderboardFilter = {}): Promise<LeaderboardRow[]> {
    const clauses: string[] = [];
    const params: SqlValue[] = [];
    if (filter.testId) {
      clauses.push('r.test_id = ?');
      params.push(filter.testId);
    }
    if (filter.subject) {
      clauses.push('t.subject = ?');
      params.push(filter.subject);
    }
    if (filter.from) {
      clauses.push('r.created_at >= ?');
      params.push(filter.from);
    }
    if (filter.to) {
      clauses.push('r.created_at <= ?');
      params.push(filter.to);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await this.db.select<RankedRow>(
      `SELECT r.attempt_id AS attemptId, u.id AS userId, u.username,
              r.test_id AS testId, t.title AS testTitle,
              r.total_score AS totalScore, r.max_score AS maxScore, r.percentage,
              r.accuracy, r.time_taken_seconds AS timeTakenSeconds, r.created_at AS createdAt
       FROM attempt_results r
       JOIN users u ON u.id = r.user_id
       JOIN tests t ON t.id = r.test_id
       ${where}
       ORDER BY r.percentage DESC, r.created_at ASC, r.attempt_id ASC`,
      params,
    );
    return rows;
  }
}
