import type { AiCompletionRequest, AiKeyStatus } from '@/domain/ai/types';

export interface ElectronAiBridge {
  keyStatus(): Promise<AiKeyStatus>;
  saveKey(key: string): Promise<void>;
  clearKey(): Promise<void>;
  complete(request: AiCompletionRequest): Promise<string>;
}

export interface ElectronApi {
  platform: 'electron';
  ai: ElectronAiBridge;
  files: {
    saveText(
      suggestedName: string,
      content: string,
      options?: { title?: string; mimeType?: string },
    ): Promise<{ saved: boolean; path?: string }>;
  };
}

declare global {
  interface Window {
    examforge?: ElectronApi;
  }
}

export function getElectronApi(): ElectronApi | undefined {
  return typeof window !== 'undefined' ? window.examforge : undefined;
}
