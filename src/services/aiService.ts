import type {
  SettingsRepository,
  TestRepository,
  UserRepository,
} from '@/data/repositories/interfaces';
import type { WeakTopic } from '@/domain/analytics';
import type { StoredUser, TestSummary } from '@/domain/entities';
import { AppError } from '@/domain/errors';
import { makeGeneratedTestId, parseAiGeneratedTest } from '@/domain/ai/output';
import { buildGenerationMessages } from '@/domain/ai/prompt';
import {
  aiGenerationInputSchema,
  aiProviderConfigSchema,
  firstZodMessage,
  readProviderConfig,
} from '@/domain/ai/settings';
import {
  AI_PROVIDER_SETTINGS_KEY,
  type AiGenerationInput,
  type AiGenerationResult,
  type AiKeyStatus,
  type AiProviderConfig,
  type AiTransport,
} from '@/domain/ai/types';
import type { ImportServiceResult, TestService } from './testService';

/** Narrow view of analytics so the generator can be unit-tested without a full database. */
export interface WeakAreaSource {
  dashboard(userId: string): Promise<{ weakTopics: WeakTopic[] }>;
}

export class AiService {
  constructor(
    private readonly settings: SettingsRepository,
    private readonly users: UserRepository,
    private readonly tests: TestRepository,
    private readonly library: TestService,
    private readonly analytics: WeakAreaSource,
    private readonly transport: AiTransport,
  ) {}

  private async requireUser(userId: string): Promise<StoredUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new AppError('Sign in with a local profile first', 'forbidden');
    return user;
  }

  async getProvider(): Promise<AiProviderConfig> {
    const stored = await this.settings.get<unknown>(AI_PROVIDER_SETTINGS_KEY);
    return readProviderConfig(stored);
  }

  async saveProvider(userId: string, input: AiProviderConfig): Promise<AiProviderConfig> {
    await this.requireUser(userId);
    const parsed = aiProviderConfigSchema.safeParse(input);
    if (!parsed.success) {
      throw new AppError(firstZodMessage(parsed.error), 'validation');
    }
    await this.settings.set(AI_PROVIDER_SETTINGS_KEY, parsed.data);
    return parsed.data;
  }

  keyStatus(): Promise<AiKeyStatus> {
    return this.transport.keyStatus();
  }

  async saveKey(userId: string, key: string): Promise<void> {
    await this.requireUser(userId);
    await this.transport.setKey(key);
  }

  async clearKey(userId: string): Promise<void> {
    await this.requireUser(userId);
    await this.transport.clearKey();
  }

  async weakAreas(userId: string, limit = 8): Promise<WeakTopic[]> {
    await this.requireUser(userId);
    const dashboard = await this.analytics.dashboard(userId);
    return dashboard.weakTopics.slice(0, limit);
  }

  async subjects(): Promise<string[]> {
    return this.tests.listSubjects();
  }

  async generate(userId: string, input: AiGenerationInput): Promise<AiGenerationResult> {
    await this.requireUser(userId);
    const parsed = aiGenerationInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new AppError(firstZodMessage(parsed.error), 'validation');
    }

    const config = await this.getProvider();
    const keyStatus = await this.transport.keyStatus();
    if (!keyStatus.stored) {
      throw new AppError(
        'Save an AI provider key in Settings before generating a test.',
        'ai_key_missing',
      );
    }

    const weakTopics =
      parsed.data.mode === 'weak_areas' ? await this.weakAreas(userId) : [];
    if (parsed.data.mode === 'weak_areas' && weakTopics.length === 0) {
      throw new AppError(
        'There is not enough graded history yet. Complete a test and answer some questions, or use another generation mode.',
        'ai_no_weak_areas',
      );
    }

    const messages = buildGenerationMessages(parsed.data, weakTopics);
    const maxOutputTokens = Math.min(
      16_384,
      Math.max(1_024, parsed.data.questionCount * 380 + 800),
    );
    const content = await this.transport.complete({
      ...config,
      messages,
      maxOutputTokens,
    });

    const baseId = makeGeneratedTestId(parsed.data);
    const testId = await this.uniqueTestId(userId, baseId);
    const parsedOutput = parseAiGeneratedTest(content, parsed.data, { testId });

    return {
      definition: parsedOutput.definition,
      warnings: parsedOutput.warnings,
      weakTopics: weakTopics.slice(0, 5),
      mode: parsed.data.mode,
    };
  }

  async saveGenerated(
    userId: string,
    definition: AiGenerationResult['definition'],
  ): Promise<ImportServiceResult> {
    await this.requireUser(userId);
    return this.library.import(JSON.stringify(definition), userId);
  }

  private async uniqueTestId(userId: string, baseId: string): Promise<string> {
    let candidate = baseId;
    let suffix = 2;
    // The source id is unique across the library. A timestamp is already very unlikely
    // to collide, but retry deterministically rather than failing an otherwise good paper.
    while (await this.tests.findSummaryBySourceId(userId, candidate)) {
      candidate = `${baseId}-${suffix}`;
      suffix += 1;
      if (suffix > 99) {
        throw new AppError(
          'Could not allocate a unique id for the generated test. Try again.',
          'ai_id_conflict',
        );
      }
    }
    return candidate;
  }

  async testsForUser(userId: string): Promise<TestSummary[]> {
    return this.tests.list(userId, { includeArchived: true });
  }
}
