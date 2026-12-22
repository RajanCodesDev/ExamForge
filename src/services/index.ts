import type { SqlDriver } from '@/data/driver';
import { migrate } from '@/data/sqlite/migrate';
import { SqliteAttemptRepository } from '@/data/repositories/attemptRepository';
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
import { ExamService } from './examService';
import { LeaderboardService } from './leaderboardService';
import { TestService } from './testService';

export interface AppServiceOptions {
  /** Tests inject a fake transport so no network request is made. */
  aiTransport?: AiTransport;
}

export interface AppServices {
  driver: SqlDriver;
  auth: AuthService;
  testLibrary: TestService;
  exam: ExamService;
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
  const testLibrary = new TestService(tests, users);
  const analytics = new AnalyticsService(tests, attempts);

  return {
    driver,
    auth: new AuthService(users),
    testLibrary,
    exam: new ExamService(tests, attempts),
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
