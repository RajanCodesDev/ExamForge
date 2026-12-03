import type {
  LeaderboardFilter,
  LeaderboardRepository,
  LeaderboardRow,
} from '@/data/repositories/interfaces';
import { AppError } from '@/domain/errors';
import { localDayEndIso, localDayStartIso } from '@/lib/dates';

export type LeaderboardMetric = 'percentage' | 'score' | 'accuracy' | 'time';

export interface LeaderboardEntry {
  rank: number;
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
  isCurrentUser: boolean;
}

/**
 * Ranking model:
 * - Without a test filter, only percentage is a comparable metric because tests may have
 *   different maximum marks and unrelated content. Raw score, accuracy, and completion
 *   time therefore require a specific test.
 * - With a test filter, each account's best result for the chosen metric is ranked.
 * - Ties fall back through percentage, raw score, accuracy, time, submission time, and
 *   finally attempt id, so ordering is total and deterministic across devices.
 */
function compare(a: LeaderboardRow, b: LeaderboardRow, metric: LeaderboardMetric): number {
  switch (metric) {
    case 'score':
      if (a.totalScore !== b.totalScore) return b.totalScore - a.totalScore;
      break;
    case 'accuracy':
      if (a.accuracy !== b.accuracy) return b.accuracy - a.accuracy;
      break;
    case 'time':
      if (a.timeTakenSeconds !== b.timeTakenSeconds) {
        return a.timeTakenSeconds - b.timeTakenSeconds;
      }
      break;
    case 'percentage':
    default:
      if (a.percentage !== b.percentage) return b.percentage - a.percentage;
      break;
  }
  if (a.percentage !== b.percentage) return b.percentage - a.percentage;
  if (a.totalScore !== b.totalScore) return b.totalScore - a.totalScore;
  if (a.accuracy !== b.accuracy) return b.accuracy - a.accuracy;
  if (a.timeTakenSeconds !== b.timeTakenSeconds) return a.timeTakenSeconds - b.timeTakenSeconds;
  if (a.createdAt !== b.createdAt) return a.createdAt.localeCompare(b.createdAt);
  return a.attemptId.localeCompare(b.attemptId);
}

export class LeaderboardService {
  constructor(private readonly repository: LeaderboardRepository) {}

  async ranking(
    currentUserId: string,
    filter: LeaderboardFilter = {},
    metric: LeaderboardMetric = 'percentage',
  ): Promise<LeaderboardEntry[]> {
    if (metric !== 'percentage' && !filter.testId) {
      throw new AppError(
        'Select a specific test to rank by score, accuracy, or completion time',
        'leaderboard_test_required',
      );
    }

    const rows = await this.repository.list({
      ...filter,
      from: localDayStartIso(filter.from),
      to: localDayEndIso(filter.to),
    });
    const bestByUser = new Map<string, LeaderboardRow>();
    for (const row of rows) {
      const current = bestByUser.get(row.userId);
      if (!current || compare(row, current, metric) < 0) bestByUser.set(row.userId, row);
    }

    return [...bestByUser.values()]
      .sort((a, b) => compare(a, b, metric))
      .map((row, index) => ({
        rank: index + 1,
        attemptId: row.attemptId,
        userId: row.userId,
        username: row.username,
        testId: row.testId,
        testTitle: row.testTitle,
        totalScore: row.totalScore,
        maxScore: row.maxScore,
        percentage: row.percentage,
        accuracy: row.accuracy,
        timeTakenSeconds: row.timeTakenSeconds,
        createdAt: row.createdAt,
        isCurrentUser: row.userId === currentUserId,
      }));
  }
}
