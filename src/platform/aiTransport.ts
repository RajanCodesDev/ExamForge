import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { AppError } from '@/domain/errors';
import {
  aiApiKeySchema,
  aiCompletionRequestSchema,
  firstZodMessage,
} from '@/domain/ai/settings';
import {
  AI_API_KEY_STORAGE_KEY,
  type AiCompletionRequest,
  type AiKeyStatus,
  type AiTransport,
} from '@/domain/ai/types';
import {
  assertProviderResponseSize,
  buildCompletionBody,
  completionEndpoint,
  extractCompletionContent,
  parseProviderPayload,
  providerErrorMessage,
} from '@/domain/ai/provider';
import { getElectronApi } from './electronApi';

function parseRequest(request: AiCompletionRequest): AiCompletionRequest {
  const parsed = aiCompletionRequestSchema.safeParse(request);
  if (!parsed.success) {
    throw new AppError(firstZodMessage(parsed.error), 'ai_invalid_request');
  }
  return parsed.data;
}

function parseKey(key: string): string {
  const parsed = aiApiKeySchema.safeParse(key);
  if (!parsed.success) {
    throw new AppError(firstZodMessage(parsed.error), 'ai_key_invalid');
  }
  return parsed.data;
}

function browserStorage(): Storage {
  if (typeof localStorage === 'undefined') {
    throw new AppError(
      'This device does not expose local storage, so the API key cannot be saved.',
      'ai_storage_unavailable',
    );
  }
  return localStorage;
}

function readBrowserKey(): string | null {
  try {
    return browserStorage().getItem(AI_API_KEY_STORAGE_KEY);
  } catch {
    return null;
  }
}

function electronTransport(api: NonNullable<ReturnType<typeof getElectronApi>>): AiTransport {
  const call = async <T>(operation: () => Promise<T>): Promise<T> => {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof AppError) throw error;
      // Electron prefixes IPC rejections with the channel name; keep only the useful text.
      const raw = error instanceof Error ? error.message : String(error);
      const message = raw
        .replace(/^Error invoking remote method '[^']+':\s*/, '')
        .replace(/^Error:\s*/, '')
        .trim();
      throw new AppError(message || 'The AI request failed in the desktop app.', 'ai_provider_error');
    }
  };

  return {
    keyStatus: () => call(() => api.ai.keyStatus()),
    setKey: (key: string) => call(() => api.ai.saveKey(parseKey(key))),
    clearKey: () => call(() => api.ai.clearKey()),
    complete: (request: AiCompletionRequest) =>
      call(() => api.ai.complete(parseRequest(request))),
  };
}

function browserTransport(): AiTransport {
  return {
    async keyStatus(): Promise<AiKeyStatus> {
      const stored = readBrowserKey() !== null;
      return {
        stored,
        secure: false,
        backend: stored ? 'browser' : 'none',
      };
    },
    async setKey(key: string): Promise<void> {
      browserStorage().setItem(AI_API_KEY_STORAGE_KEY, parseKey(key));
    },
    async clearKey(): Promise<void> {
      browserStorage().removeItem(AI_API_KEY_STORAGE_KEY);
    },
    async complete(request: AiCompletionRequest): Promise<string> {
      const parsed = parseRequest(request);
      const key = readBrowserKey();
      if (!key) {
        throw new AppError(
          'Save an API key in Settings before generating a test.',
          'ai_key_missing',
        );
      }

      const url = completionEndpoint(parsed.baseUrl);
      const body = buildCompletionBody(parsed);
      const headers = {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };

      if (Capacitor.isNativePlatform()) {
        return completeNative(url, headers, body);
      }
      return completeWeb(url, headers, body);
    },
  };
}

async function completeNative(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
): Promise<string> {
  try {
    const response = await CapacitorHttp.request({
      url,
      method: 'POST',
      headers,
      data: body,
      connectTimeout: 60_000,
      readTimeout: 120_000,
      disableRedirects: true,
    });
    const payload =
      typeof response.data === 'string' ? parseProviderPayload(response.data) : response.data;
    if (response.status < 200 || response.status >= 300) {
      throw new AppError(
        providerErrorMessage(response.status, payload),
        'ai_provider_error',
      );
    }
    const content = extractCompletionContent(payload);
    if (!content) {
      throw new AppError(
        'The AI provider returned an empty response. Check the model name and try again.',
        'ai_invalid_output',
      );
    }
    return content;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      'Could not reach the AI provider from this device. Check the base URL, network connection, and provider settings.',
      'ai_network',
    );
  }
}

async function completeWeb(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120_000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
      redirect: 'error',
    });
    const text = await response.text();
    assertProviderResponseSize(text);
    const payload = parseProviderPayload(text);
    if (!response.ok) {
      throw new AppError(
        providerErrorMessage(response.status, payload),
        'ai_provider_error',
      );
    }
    const content = extractCompletionContent(payload);
    if (!content) {
      throw new AppError(
        'The AI provider returned an empty response. Check the model name and try again.',
        'ai_invalid_output',
      );
    }
    return content;
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (controller.signal.aborted) {
      throw new AppError('The AI request timed out after 120 seconds.', 'ai_timeout');
    }
    throw new AppError(
      'Could not reach the AI provider. Check the base URL, the network connection, and whether the provider allows browser requests (CORS).',
      'ai_network',
    );
  } finally {
    clearTimeout(timeout);
  }
}

export function createAiTransport(): AiTransport {
  const api = getElectronApi();
  return api ? electronTransport(api) : browserTransport();
}
