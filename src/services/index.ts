import type { SqlDriver } from '@/data/driver';
import { migrate } from '@/data/sqlite/migrate';
import { SqliteAttemptRepository } from '@/data/repositories/attemptRepository';
import { SqliteLeaderboardRepository } from '@/data/repositories/leaderboardRepository';
import { SqliteTestRepository } from '@/data/repositories/testRepository';
import { SqliteUserRepository } from '@/data/repositories/userRepository';
import { AnalyticsService } from './analyticsService';
import { AuthService } from './authService';
import { BackupService } from './backupService';
import { ExamService } from './examService';
import { LeaderboardService } from './leaderboardService';
import { TestService } from './testService';

export interface AppServices {
  driver: SqlDriver;
  auth: AuthService;
  testLibrary: TestService;
  exam: ExamService;
  analytics: AnalyticsService;
  leaderboard: LeaderboardService;
  backup: BackupService;
  schemaVersion: number;
}

export async function createAppServices(driver: SqlDriver): Promise<AppServices> {
  const migration = await migrate(driver);
  const users = new SqliteUserRepository(driver);
  const tests = new SqliteTestRepository(driver);
  const attempts = new SqliteAttemptRepository(driver);
  const leaderboardRepository = new SqliteLeaderboardRepository(driver);

  return {
    driver,
    auth: new AuthService(users),
    testLibrary: new TestService(tests, users),
    exam: new ExamService(tests, attempts),
    analytics: new AnalyticsService(tests, attempts),
    leaderboard: new LeaderboardService(leaderboardRepository),
    backup: new BackupService(driver),
    schemaVersion: migration.currentVersion,
  };
}
