import type { SqlDriver } from '@/data/driver';
import { migrate } from '@/data/sqlite/migrate';
import { SqliteAttemptRepository } from '@/data/repositories/attemptRepository';
import { SqliteDailyQuizRepository } from '@/data/repositories/dailyQuizRepository';
import { SqliteLeaderboardRepository } from '@/data/repositories/leaderboardRepository';
import { SqliteSettingsRepository } from '@/data/repositories/settingsRepository';
import { SqliteTestRepository } from '@/data/repositories/testRepository';
import { SqliteUserRepository } from '@/data/repositories/userRepository';
import type { AiTransport } from '@/domain/ai/types';
import { createAiTransport } from '@/platform/aiTransport';
import { AiService } from './aiService';
import { AnalyticsService } from './analyticsService';
import { AuthService } from './authService';
import { BackupService } from './backupService';
import { CloudSyncService } from './cloudSyncService';
import { createCloudDailyQuizRemote, type DailyQuizRemote } from './dailyQuizRemote';
import { DailyQuizService } from './dailyQuizService';
import { ExamService } from './examService';
import { LeaderboardService } from './leaderboardService';
import { TestService } from './testService';

export interface AppServiceOptions {
  /** Tests inject a fake transport so no network request is made. */
  aiTransport?: AiTransport;
  /** Tests inject a fake Daily Quiz remote; `null` forces offline/cache-only mode. */
  dailyQuizRemote?: DailyQuizRemote | null;
}

export interface AppServices {
  driver: SqlDriver;
  auth: AuthService;
  testLibrary: TestService;
  exam: ExamService;
  dailyQuiz: DailyQuizService;
  analytics: AnalyticsService;
  leaderboard: LeaderboardService;
  backup: BackupService;
  cloudSync: CloudSyncService;
  ai: AiService;
  schemaVersion: number;
}

export async function createAppServices(
  driver: SqlDriver,
  options: AppServiceOptions = {},
): Promise<AppServices> {
  const migration = await migrate(driver);
  const users = new SqliteUserRepository(driver);
  const tests = new SqliteTestRepository(driver);
  const attempts = new SqliteAttemptRepository(driver);
  const leaderboardRepository = new SqliteLeaderboardRepository(driver);
  const settings = new SqliteSettingsRepository(driver);
  const dailyQuizzes = new SqliteDailyQuizRepository(driver);
  const testLibrary = new TestService(tests, users);
  const analytics = new AnalyticsService(tests, attempts);
  const dailyQuizRemote =
    options.dailyQuizRemote === undefined
      ? createCloudDailyQuizRemote()
      : options.dailyQuizRemote;

  return {
    driver,
    auth: new AuthService(users),
    testLibrary,
    exam: new ExamService(tests, attempts),
    dailyQuiz: new DailyQuizService(dailyQuizzes, tests, users, dailyQuizRemote),
    analytics,
    leaderboard: new LeaderboardService(leaderboardRepository),
    backup: new BackupService(driver),
    cloudSync: new CloudSyncService(),
    ai: new AiService(
      settings,
      users,
      tests,
      testLibrary,
      analytics,
      options.aiTransport ?? createAiTransport(),
    ),
    schemaVersion: migration.currentVersion,
  };
}
