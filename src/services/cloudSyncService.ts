import type { ExamCategory } from '@/domain/test/schema';
import type { TestDefinition } from '@/domain/test/schema';

export interface SharedTestSummary {
  id: string;
  ownerUsername: string;
  title: string;
  description: string;
  subject: string;
  category: string;
  difficulty: string;
  exam: ExamCategory | null;
  durationSeconds: number;
  questionCount: number;
  totalMarks: number;
  version: number;
  tags: string[];
  createdAt: string;
  testId?: string;
  sourceId?: string;
}

export interface SharedTest extends SharedTestSummary {
  definition: TestDefinition;
}

export interface SharedTestSearchResult {
  ownerUsername: string;
  tests: SharedTestSummary[];
}

export interface SharedTestCollection {
  ownerUsername: string;
  tests: SharedTest[];
  invalidCount: number;
}

export type ProfilePullResult = 'restored' | 'up_to_date' | 'missing';

export class CloudSyncService {
  isConfigured(): boolean {
    return false;
  }

  async searchTestsByUsername(_username: string): Promise<SharedTestSearchResult | null> {
    return null;
  }

  async getUserTests(_username: string): Promise<SharedTestCollection | null> {
    return null;
  }

  async getUserTest(_username: string, _testId: string): Promise<SharedTest | null> {
    return null;
  }

  async pullProfileSnapshot(_username: string, _driver: unknown): Promise<ProfilePullResult> {
    return 'missing';
  }

  async pushProfileSnapshot(_username: string, _driver: unknown): Promise<boolean> {
    return false;
  }

  async deleteProfileSnapshot(_username: string): Promise<void> {
    return;
  }
}