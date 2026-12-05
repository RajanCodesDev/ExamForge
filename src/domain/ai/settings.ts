import { z } from 'zod';
import {
  aiDifficultyChoices,
  aiGenerationModes,
  DEFAULT_AI_PROVIDER,
  type AiProviderConfig,
} from './types';

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '[::1]'
  );
}

export function validateProviderBaseUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'Enter a valid API base URL, for example https://api.openai.com/v1';
  }

  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopbackHost(url.hostname))) {
    return 'Use HTTPS. Plain HTTP is allowed only for localhost model servers.';
  }
  if (url.username || url.password) {
    return 'Do not put credentials in the URL. Save the API key separately.';
  }
  if (url.search || url.hash) {
    return 'The API base URL cannot contain a query string or fragment.';
  }
  return null;
}

export function normaliseBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

export const aiProviderConfigSchema = z
  .object({
    baseUrl: z
      .string()
      .trim()
      .min(1, 'Enter the provider API base URL')
      .max(500)
      .superRefine((value, ctx) => {
        const message = validateProviderBaseUrl(value);
        if (message) ctx.addIssue({ code: 'custom', message });
      })
      .transform(normaliseBaseUrl),
    model: z.string().trim().min(1, 'Enter a model name').max(200),
    temperature: z.number().min(0, 'Temperature must be between 0 and 2').max(2),
    jsonMode: z.boolean(),
  })
  .strict();

export const aiApiKeySchema = z
  .string()
  .trim()
  .min(8, 'The API key looks too short')
  .max(4096, 'The API key is too long')
  // eslint-disable-next-line no-control-regex
  .refine((value) => !/[\u0000-\u001f\u007f\s]/.test(value), {
    message: 'The API key must not contain spaces or control characters',
  });

export const aiCompletionMessageSchema = z
  .object({
    role: z.enum(['system', 'user']),
    content: z.string().min(1).max(80_000),
  })
  .strict();

export const aiCompletionRequestSchema = z
  .object({
    baseUrl: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .superRefine((value, ctx) => {
        const message = validateProviderBaseUrl(value);
        if (message) ctx.addIssue({ code: 'custom', message });
      })
      .transform(normaliseBaseUrl),
    model: z.string().trim().min(1).max(200),
    messages: z.array(aiCompletionMessageSchema).min(1).max(8),
    temperature: z.number().min(0).max(2),
    maxOutputTokens: z.number().int().min(64).max(16_384),
    jsonMode: z.boolean().default(true),
  })
  .strict()
  .superRefine((value, ctx) => {
    const total = value.messages.reduce((sum, message) => sum + message.content.length, 0);
    if (total > 160_000) {
      ctx.addIssue({ code: 'custom', path: ['messages'], message: 'The AI request is too large' });
    }
  });

export const aiGenerationInputSchema = z
  .object({
    mode: z.enum(aiGenerationModes),
    subject: z.string().trim().max(120).optional(),
    chapter: z.string().trim().max(160).optional(),
    topics: z.string().trim().max(300).optional(),
    questionCount: z.number().int().min(3, 'Generate at least 3 questions').max(50),
    difficulty: z.enum(aiDifficultyChoices),
    durationMinutes: z.number().int().min(5, 'Give the test at least 5 minutes').max(240),
  })
  .strict()
  .superRefine((value, ctx) => {
    const subject = value.subject?.trim();
    if (value.mode === 'new_exam' && !subject) {
      ctx.addIssue({ code: 'custom', path: ['subject'], message: 'Enter a subject' });
    }
    if (value.mode === 'unit_test' && !subject) {
      ctx.addIssue({ code: 'custom', path: ['subject'], message: 'Enter a subject' });
    }
    if (value.mode === 'unit_test' && !value.chapter?.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['chapter'],
        message: 'Enter the chapter or unit for a unit test',
      });
    }
    if (value.mode === 'subject_test' && !subject) {
      ctx.addIssue({ code: 'custom', path: ['subject'], message: 'Enter a subject name' });
    }
  });

export function firstZodMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'The request is invalid';
}

export function readProviderConfig(value: unknown): AiProviderConfig {
  const parsed = aiProviderConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_AI_PROVIDER;
}
