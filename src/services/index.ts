import type { RpcClient } from '@/data/rpcClient';
import { PgliteRpcClient } from '@/data/pglite/rpcClient';
import { SupabaseRpcClient } from '@/data/supabase/rpcClient';
import { SupabaseAttemptRepository } from '@/data/repositories/attemptRepository';
import { SupabaseDailyQuizRepository } from '@/data/repositories/dailyQuizRepository';
import { SupabaseLeaderboardRepository } from '@/data/repositories/leaderboardRepository';
import { SupabaseSettingsRepository } from '@/data/repositories/settingsRepository';
import { SupabaseTestRepository } from '@/data/repositories/testRepository';
import { SupabaseUserRepository } from '@/data/repositories/userRepository';
import type { AiTransport } from '@/domain/ai/types';
import { createAiTransport } from '@/platform/aiTransport';
import { AiService } from './aiService';
import { AnalyticsService } from './analyticsService';
import { AuthService } from './authService';
import { DailyQuizService } from './dailyQuizService';
import { ExamService } from './examService';
import { LeaderboardService } from './leaderboardService';
import { CloudSyncService } from './cloudSyncService';
import { TestService } from './testService';
import { createCloudDailyQuizRemote, type DailyQuizRemote } from './dailyQuizRemote';

export interface AppServiceOptions {
  aiTransport?: AiTransport;
  dailyQuizRemote?: DailyQuizRemote | null;
}

export interface AppServices {
  rpc: RpcClient;
  driver: RpcClient;
  auth: AuthService;
  testLibrary: TestService;
  exam: ExamService;
  dailyQuiz: DailyQuizService;
  analytics: AnalyticsService;
  leaderboard: LeaderboardService;
  backup: {
    exportDatabase(): Promise<{ location?: string; fileName: string; method: string }>;
    createSnapshot(_label?: string): Promise<{ location?: string; fileName: string }>;
    restoreDatabase(): Promise<{ restored: boolean }>;
    restoreBytes(_bytes: Uint8Array): Promise<{ requiresReload: boolean }>;
  };
  cloudSync: CloudSyncService;
  ai: AiService;
  schemaVersion: number;
}

function toRpcClient(client: unknown): RpcClient {
  if (
    client &&
    typeof client === 'object' &&
    'auth' in (client as Record<string, unknown>) &&
    'from' in (client as Record<string, unknown>)
  ) {
    return new SupabaseRpcClient(client as never);
  }
  if (client && typeof client === 'object' && typeof (client as { query?: unknown }).query === 'function' && typeof (client as { rpc?: unknown }).rpc !== 'function') {
    return new PgliteRpcClient(client as never);
  }
  if (client && typeof client === 'object' && typeof (client as { rpc?: unknown }).rpc === 'function') {
    // Could be our RpcClient or a Supabase-like client; disambiguate by presence of .from
    const maybe = client as { from?: unknown };
    if (typeof maybe.from === 'function') {
      return new SupabaseRpcClient(client as never);
    }
    return client as RpcClient;
  }
  throw new Error('Unsupported database client');
}

export async function createAppServices(
  client: unknown,
  options: AppServiceOptions = {},
): Promise<AppServices> {
  const rpc = toRpcClient(client);
  const users = new SupabaseUserRepository(rpc);
  const tests = new SupabaseTestRepository(rpc);
  const attempts = new SupabaseAttemptRepository(rpc);
  const leaderboardRepository = new SupabaseLeaderboardRepository(rpc);
  const settings = new SupabaseSettingsRepository(rpc);
  const dailyQuizzes = new SupabaseDailyQuizRepository(rpc);
  const testLibrary = new TestService(tests, users);
  const analytics = new AnalyticsService(tests, attempts);
  const dailyQuizRemote =
    options.dailyQuizRemote === undefined
      ? createCloudDailyQuizRemote()
      : options.dailyQuizRemote;

  const backup = {
    async exportDatabase() {
      return { fileName: 'examforge-backup.json', method: 'download' };
    },
    async createSnapshot(_label?: string) {
      return { fileName: 'examforge-snapshot.json' };
    },
    async restoreDatabase() {
      return { restored: false };
    },
    async restoreBytes(_bytes: Uint8Array) {
      return { requiresReload: false };
    },
  };
  return {
    rpc,
    driver: rpc,
    auth: new AuthService(users),
    testLibrary,
    exam: new ExamService(tests, attempts),
    dailyQuiz: new DailyQuizService(dailyQuizzes, tests, users, dailyQuizRemote),
    analytics,
    leaderboard: new LeaderboardService(leaderboardRepository),
    backup,
    cloudSync: new CloudSyncService(),
    ai: new AiService(
      settings,
      users,
      tests,
      testLibrary,
      analytics,
      options.aiTransport ?? createAiTransport(),
    ),
    schemaVersion: 1,
  };
}