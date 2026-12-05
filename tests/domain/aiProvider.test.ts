import { describe, expect, it } from 'vitest';
import {
  buildCompletionBody,
  completionEndpoint,
  extractCompletionContent,
  providerErrorMessage,
} from '@/domain/ai/provider';
import type { AiCompletionRequest } from '@/domain/ai/types';

const request: AiCompletionRequest = {
  baseUrl: 'https://api.example.com/v1/',
  model: 'test-model',
  messages: [{ role: 'user', content: 'hello' }],
  temperature: 0.2,
  maxOutputTokens: 512,
  jsonMode: true,
};

describe('AI provider transport helpers', () => {
  it('normalises the endpoint and requests JSON mode', () => {
    expect(completionEndpoint(request.baseUrl)).toBe(
      'https://api.example.com/v1/chat/completions',
    );
    expect(buildCompletionBody(request)).toMatchObject({
      model: 'test-model',
      max_tokens: 512,
      response_format: { type: 'json_object' },
      stream: false,
    });
    expect(buildCompletionBody({ ...request, jsonMode: false })).not.toHaveProperty(
      'response_format',
    );
  });

  it('reads string and block-array content', () => {
    expect(
      extractCompletionContent({ choices: [{ message: { content: '{"title":"x"}' } }] }),
    ).toBe('{"title":"x"}');
    expect(
      extractCompletionContent({
        choices: [{ message: { content: [{ text: 'part one' }, { text: 'part two' }] } }],
      }),
    ).toBe('part one\npart two');
  });

  it('returns null for an empty or malformed payload', () => {
    expect(extractCompletionContent(null)).toBeNull();
    expect(extractCompletionContent({})).toBeNull();
    expect(extractCompletionContent({ choices: [] })).toBeNull();
    expect(extractCompletionContent({ choices: [{ message: {} }] })).toBeNull();
  });

  it('turns provider errors into safe, useful messages', () => {
    expect(providerErrorMessage(401, { error: { message: 'Invalid API key' } })).toMatch(
      /rejected the API key.*Invalid API key/i,
    );
    expect(providerErrorMessage(429, { error: 'slow down' })).toMatch(/rate-limiting/i);
    expect(providerErrorMessage(500, null)).toMatch(/HTTP 500/);
  });
});
