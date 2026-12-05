import { AppError } from '@/domain/errors';
import type { AiCompletionRequest } from './types';

export const MAX_PROVIDER_RESPONSE_CHARS = 2_000_000;

export function completionEndpoint(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
}

export function buildCompletionBody(request: AiCompletionRequest): Record<string, unknown> {
  return {
    model: request.model,
    messages: request.messages,
    temperature: request.temperature,
    max_tokens: request.maxOutputTokens,
    stream: false,
    ...(request.jsonMode ? { response_format: { type: 'json_object' } } : {}),
  };
}

function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}…`;
}

export function parseProviderPayload(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export function assertProviderResponseSize(text: string): void {
  if (text.length > MAX_PROVIDER_RESPONSE_CHARS) {
    throw new AppError(
      'The AI provider returned an oversized response. Try a smaller question count or another model.',
      'ai_provider_response_too_large',
    );
  }
}

export function extractCompletionContent(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const first = choices[0];
  if (!first || typeof first !== 'object') return null;
  const message = (first as { message?: unknown }).message;
  if (!message || typeof message !== 'object') return null;
  const content = (message as { content?: unknown }).content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    const parts = content
      .map((part) => {
        if (!part || typeof part !== 'object') return '';
        const text = (part as { text?: unknown }).text;
        return typeof text === 'string' ? text : '';
      })
      .filter((part) => part.length > 0);
    return parts.length > 0 ? parts.join('\n') : null;
  }
  return null;
}

export function providerErrorMessage(status: number, payload: unknown): string {
  let detail = '';
  if (payload && typeof payload === 'object') {
    const error = (payload as { error?: unknown }).error;
    if (typeof error === 'string') {
      detail = error;
    } else if (error && typeof error === 'object') {
      const message = (error as { message?: unknown }).message;
      if (typeof message === 'string') detail = message;
    }
    if (!detail) {
      const message = (payload as { message?: unknown }).message;
      if (typeof message === 'string') detail = message;
    }
  }
  const suffix = detail ? `: ${truncate(detail.replace(/\s+/g, ' ').trim(), 300)}` : '';
  if (status === 401 || status === 403) {
    return `The AI provider rejected the API key (HTTP ${status})${suffix}`;
  }
  if (status === 429) {
    return `The AI provider is rate-limiting this key (HTTP 429)${suffix}`;
  }
  return `The AI provider returned HTTP ${status}${suffix}`;
}
