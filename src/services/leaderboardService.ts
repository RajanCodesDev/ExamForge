import type { LeaderboardFilter, LeaderboardRepository, LeaderboardRow } from '@/data/repositories/interfaces';

export type LeaderboardMetric = 'percentage' | 'score' | 'accuracy' | 'time';

export interface LeaderboardEntry {
  rank: number;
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

function isBetter(candidate: LeaderboardRow, current: LeaderboardRow, metric: LeaderboardMetric): boolean {
  switch (metric) {
    case 'score':
      return (
        candidate.totalScore > current.totalScore ||
        (candidate.totalScore === current.totalScore && candidate.percentage > current.percentage)
      );
    case 'accuracy':
      return (
        candidate.accuracy > current.accuracy ||
        (candidate.accuracy === current.accuracy && candidate.percentage > current.percentage)
      );
    case 'time':
      return (
        candidate.timeTakenSeconds < current.timeTakenSeconds ||
        (candidate.timeTakenSeconds === current.timeTakenSeconds &&
          candidate.percentage > current.percentage)
      );
    case 'percentage':
    default:
      return (
        candidate.percentage > current.percentage ||
        (candidate.percentage === current.percentage &&
          candidate.timeTakenSeconds < current.timeTakenSeconds)
      );
  }
}

function compare(a: LeaderboardRow, b: LeaderboardRow, metric: LeaderboardMetric): number {
  if (isBetter(a, b, metric)) return -1;
  if (isBetter(b, a, metric)) return 1;
  return a.createdAt.localeCompare(b.createdAt);
}

export class LeaderboardService {
  constructor(private readonly repository: LeaderboardRepository) {}

  async ranking(
    currentUserId: string,
    filter: LeaderboardFilter = {},
    metric: LeaderboardMetric = 'percentage',
  ): Promise<LeaderboardEntry[]> {
    const rows = await this.repository.list(filter);
    const bestByUser = new Map<string, LeaderboardRow>();
    for (const row of rows) {
      const current = bestByUser.get(row.userId);
      if (!current || isBetter(row, current, metric)) bestByUser.set(row.userId, row);
    }

    return [...bestByUser.values()]
      .sort((a, b) => compare(a, b, metric))
      .map((row, index) => ({
        rank: index + 1,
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
