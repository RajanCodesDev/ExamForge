import { beforeAll, describe, expect, it } from 'vitest';
import type { WeakTopic } from '@/domain/analytics';
import type { AiCompletionRequest, AiKeyStatus, AiTransport } from '@/domain/ai/types';
// repositories imported lazily if needed
import { AiService } from '@/services/aiService';
import { createAppServices, type AppServices } from '@/services';
import { TestService } from '@/services/testService';
import { createMemoryDriver } from '../helpers/pglite';

class FakeTransport implements AiTransport {
  stored = false;
  key: string | null = null;
  calls: AiCompletionRequest[] = [];

  constructor(private content: string) {}

  async keyStatus(): Promise<AiKeyStatus> {
    return { stored: this.stored, secure: true, backend: 'os' };
  }

  async setKey(key: string): Promise<void> {
    this.key = key;
    this.stored = true;
  }

  async clearKey(): Promise<void> {
    this.key = null;
    this.stored = false;
  }

  async complete(request: AiCompletionRequest): Promise<string> {
    this.calls.push(request);
    return this.content;
  }
}

function generatedExam(questionCount = 3) {
  const questions = Array.from({ length: questionCount }, (_, index) => ({
    type: 'single_choice',
    prompt: `Generated question ${index + 1} about the chapter?`,
    options: ['First', 'Second', 'Third', 'Fourth'],
    correctOptionIndex: index % 4,
    explanation: 'A short explanation.',
  }));
  return JSON.stringify({
    title: 'AI Generated Unit Test',
    description: 'Generated for the chapter.',
    tags: ['chapter', 'practice'],
    sections: [{ title: 'Section A', questions }],
  });
}

const weakTopics: WeakTopic[] = [
  {
    topic: 'Fractions',
    total: 12,
    correct: 3,
    incorrect: 9,
    unanswered: 0,
    score: 3,
    maxScore: 12,
    accuracy: 25,
  },
];

let services: AppServices;
let transport: FakeTransport;
let userId: string;

beforeAll(async () => {
  const driver = await createMemoryDriver();
  transport = new FakeTransport(generatedExam());
  services = await createAppServices(driver, { aiTransport: transport });
  const user = await services.auth.register({
    username: 'ai.user',
    email: 'ai@example.com',
    password: 'StrongPass1!',
    confirmPassword: 'StrongPass1!',
  });
  userId = user.id;
});

describe('AI generation service', () => {
  it('starts from safe defaults and persists a validated provider', async () => {
    const defaults = await services.ai.getProvider();
    expect(defaults.baseUrl).toBe('https://api.openai.com/v1');
    expect(defaults.jsonMode).toBe(true);

    const saved = await services.ai.saveProvider(userId, {
      baseUrl: 'https://api.example.com/v1///',
      model: 'example-model',
      temperature: 0.3,
      jsonMode: false,
    });
    expect(saved.baseUrl).toBe('https://api.example.com/v1');
    expect((await services.ai.getProvider()).model).toBe('example-model');
  });

  it('rejects insecure or credential-bearing base URLs', async () => {
    await expect(
      services.ai.saveProvider(userId, {
        baseUrl: 'http://api.example.com/v1',
        model: 'x',
        temperature: 0.2,
        jsonMode: true,
      }),
    ).rejects.toThrow(/HTTPS/i);

    await expect(
      services.ai.saveProvider(userId, {
        baseUrl: 'https://user:secret@api.example.com/v1',
        model: 'x',
        temperature: 0.2,
        jsonMode: true,
      }),
    ).rejects.toThrow(/credentials/i);
  });

  it('refuses generation until a key is saved', async () => {
    await expect(
      services.ai.generate(userId, {
        mode: 'unit_test',
        subject: 'Science',
        chapter: 'Chemical reactions',
        questionCount: 3,
        difficulty: 'medium',
        durationMinutes: 15,
      }),
    ).rejects.toMatchObject({ code: 'ai_key_missing' });
  });

  it('generates, validates, and imports a unit test with the saved key', async () => {
    await services.ai.saveKey(userId, 'sk-test-1234567890');
    expect((await services.ai.keyStatus()).stored).toBe(true);
    expect(transport.key).toBe('sk-test-1234567890');

    const result = await services.ai.generate(userId, {
      mode: 'unit_test',
      subject: 'Science',
      chapter: 'Chemical reactions',
      questionCount: 3,
      difficulty: 'medium',
      durationMinutes: 15,
    });

    expect(result.definition.id).toMatch(/^ai-/);
    expect(result.definition.sections[0]?.questions).toHaveLength(3);
    expect(result.definition.durationSeconds).toBe(900);
    expect(transport.calls).toHaveLength(1);
    expect(transport.calls[0]?.model).toBe('example-model');
    expect(transport.calls[0]?.messages[1]?.content).toContain('Chemical reactions');
    expect(transport.calls[0]?.jsonMode).toBe(false);

    const imported = await services.ai.saveGenerated(userId, result.definition);
    expect(imported.status).toBe('imported');
    const detail = await services.testLibrary.detail(userId, imported.testId);
    expect(detail?.title).toBe(result.definition.title);
    expect(detail?.versions[0]?.definition.id).toBe(result.definition.id);
  });

  it('does not generate weak-area practice without graded history', async () => {
    await expect(
      services.ai.generate(userId, {
        mode: 'weak_areas',
        questionCount: 3,
        difficulty: 'mixed',
        durationMinutes: 15,
      }),
    ).rejects.toMatchObject({ code: 'ai_no_weak_areas' });
  });

  it('passes weak topics to the model when history exists', async () => {
    const { SqliteUserRepository } = await import('@/data/repositories/userRepository');
    const { SqliteTestRepository } = await import('@/data/repositories/testRepository');
    const { SqliteSettingsRepository } = await import('@/data/repositories/settingsRepository');
    const users = new SqliteUserRepository(services.rpc);
    const tests = new SqliteTestRepository(services.rpc);
    const settings = new SqliteSettingsRepository(services.rpc);
    const library = new TestService(tests, users);
    const weakTransport = new FakeTransport(generatedExam());
    await weakTransport.setKey('sk-test-1234567890');
    const service = new AiService(
      settings,
      users,
      tests,
      library,
      { dashboard: async () => ({ weakTopics }) },
      weakTransport,
    );

    const result = await service.generate(userId, {
      mode: 'weak_areas',
      questionCount: 3,
      difficulty: 'mixed',
      durationMinutes: 15,
    });

    expect(result.weakTopics[0]?.topic).toBe('Fractions');
    expect(weakTransport.calls[0]?.messages[1]?.content).toContain('Fractions (25% accuracy)');
  });

  it('validates mode-specific required fields before calling the provider', async () => {
    const callsBefore = transport.calls.length;
    await expect(
      services.ai.generate(userId, {
        mode: 'unit_test',
        subject: 'Science',
        questionCount: 3,
        difficulty: 'medium',
        durationMinutes: 15,
      }),
    ).rejects.toThrow(/chapter/i);
    expect(transport.calls).toHaveLength(callsBefore);
  });

  it('clears the key from the platform store', async () => {
    await services.ai.clearKey(userId);
    expect(await services.ai.keyStatus()).toMatchObject({ stored: false });
  });
});
