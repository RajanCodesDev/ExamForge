import type { RpcClient } from '@/data/rpcClient';
import {
  testDefinitionSchema,
  type ExamCategory,
  type TestDefinition,
} from '@/domain/test/schema';

export interface SharedTestSummary {
  /** The test's source id from the definition (unique per author). */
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

/** A profile's complete shared library read from one normalized query. */
export interface SharedTestCollection {
  ownerUsername: string;
  tests: SharedTest[];
  /** Entries whose stored definition failed validation or parsing. */
  invalidCount: number;
}

interface SharedTestRow {
  id: string;
  ownerUsername: string;
  title: string;
  description: string | null;
  subject: string;
  category: string;
  difficulty: string;
  exam: string | null;
  durationSeconds: number | string;
  questionCount: number | string;
  totalMarks: number | string;
  version: number | string;
  tags: unknown;
  createdAt: string;
  definition?: unknown;
}

interface SharedSearchPayload {
  ownerUsername: string;
  tests: SharedTestRow[];
}

function toNumber(value: number | string, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toTags(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((tag): tag is string => typeof tag === 'string');
  }
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed)
        ? parsed.filter((tag): tag is string => typeof tag === 'string')
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapSummary(row: SharedTestRow): SharedTestSummary {
  const exam: ExamCategory | null =
    row.exam === 'ASRB Prelims' || row.exam === 'ASRB Mains' || row.exam === 'NET English'
      ? row.exam
      : null;
  return {
    id: row.id,
    ownerUsername: row.ownerUsername,
    title: row.title,
    description: row.description ?? '',
    subject: row.subject,
    category: row.category,
    difficulty: row.difficulty,
    exam,
    durationSeconds: toNumber(row.durationSeconds),
    questionCount: toNumber(row.questionCount),
    totalMarks: toNumber(row.totalMarks),
    version: toNumber(row.version, 1),
    tags: toTags(row.tags),
    createdAt: row.createdAt,
  };
}

function parseDefinition(raw: unknown): TestDefinition | null {
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const parsed = testDefinitionSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * Shared username test discovery backed by the normalized Supabase tables.
 * It only reads active tests a profile imported; no snapshot rows are written.
 */
export class CloudSyncService {
  constructor(private readonly rpc: RpcClient) {}

  isConfigured(): boolean {
    return true;
  }

  async searchTestsByUsername(username: string): Promise<SharedTestSearchResult | null> {
    const name = username.trim();
    if (!name) return null;
    const data = await this.rpc.rpc<SharedSearchPayload | null>('app_shared_test_search', {
      p_username: name,
    });
    if (!data) return null;
    return {
      ownerUsername: data.ownerUsername,
      tests: (data.tests ?? []).map(mapSummary),
    };
  }

  async getUserTests(username: string): Promise<SharedTestCollection | null> {
    const name = username.trim();
    if (!name) return null;
    const data = await this.rpc.rpc<SharedSearchPayload | null>('app_shared_tests_collection', {
      p_username: name,
    });
    if (!data) return null;
    const tests: SharedTest[] = [];
    let invalidCount = 0;
    for (const row of data.tests ?? []) {
      const definition = parseDefinition(row.definition);
      if (!definition) {
        invalidCount += 1;
        continue;
      }
      tests.push({ ...mapSummary(row), definition });
    }
    return { ownerUsername: data.ownerUsername, tests, invalidCount };
  }

  async getUserTest(username: string, testId: string): Promise<SharedTest | null> {
    const name = username.trim();
    if (!name || !testId) return null;
    const row = await this.rpc.rpc<SharedTestRow | null>('app_shared_test_get', {
      p_username: name,
      p_source_id: testId,
    });
    if (!row) return null;
    const definition = parseDefinition(row.definition);
    if (!definition) {
      throw new Error('This shared test definition is invalid');
    }
    return { ...mapSummary(row), definition };
  }
}
