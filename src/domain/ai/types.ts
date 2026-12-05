import type { Difficulty, TestDefinition } from '@/domain/test/schema';
import type { WeakTopic } from '@/domain/analytics';

export const aiGenerationModes = [
  'new_exam',
  'weak_areas',
  'unit_test',
  'subject_test',
] as const;

export type AiGenerationMode = (typeof aiGenerationModes)[number];

export const aiDifficultyChoices = ['easy', 'medium', 'hard', 'mixed'] as const;
export type AiDifficultyChoice = (typeof aiDifficultyChoices)[number];

export interface AiProviderConfig {
  /** OpenAI-compatible API root, for example https://api.openai.com/v1. */
  baseUrl: string;
  model: string;
  temperature: number;
  /** Ask the provider for a JSON response when it supports response_format. */
  jsonMode: boolean;
}

export interface AiKeyStatus {
  stored: boolean;
  /** True only when the platform stores the key with OS-backed encryption. */
  secure: boolean;
  /** Human-readable storage location: os, browser, or none. */
  backend: 'os' | 'browser' | 'none';
}

export interface AiCompletionMessage {
  role: 'system' | 'user';
  content: string;
}

export interface AiCompletionRequest {
  baseUrl: string;
  model: string;
  messages: AiCompletionMessage[];
  temperature: number;
  maxOutputTokens: number;
  jsonMode: boolean;
}

export interface AiTransport {
  keyStatus(): Promise<AiKeyStatus>;
  setKey(key: string): Promise<void>;
  clearKey(): Promise<void>;
  complete(request: AiCompletionRequest): Promise<string>;
}

export interface AiGenerationInput {
  mode: AiGenerationMode;
  subject?: string;
  chapter?: string;
  topics?: string;
  questionCount: number;
  difficulty: AiDifficultyChoice;
  durationMinutes: number;
}

export interface AiGenerationResult {
  definition: TestDefinition;
  warnings: string[];
  weakTopics: WeakTopic[];
  mode: AiGenerationMode;
}

export const DEFAULT_AI_PROVIDER: AiProviderConfig = {
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  temperature: 0.2,
  jsonMode: true,
};

export const AI_PROVIDER_SETTINGS_KEY = 'ai.provider.v1';
export const AI_API_KEY_STORAGE_KEY = 'examforge.ai.api-key.v1';

export function defaultDifficulty(input: AiDifficultyChoice): Difficulty {
  return input === 'mixed' ? 'medium' : input;
}
